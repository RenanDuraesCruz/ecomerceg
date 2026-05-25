import { z } from "zod";

import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { requireSessionWith } from "@/lib/account-scope";

const PROJECT_TYPE = "PRODUTOS_NOVOS";

const bodySchema = z.object({
  itemIds: z.array(z.string()).min(1).max(500),
});

// Erro semântico usado pra propagar 409 do dentro da transação.
class ConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConflictError";
  }
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export async function POST(
  request: Request,
  ctx: RouteContext<"/api/produtos-novos/[id]/pull-from-parent">,
) {
  const session = await auth();
  const guard = await requireSessionWith(session, "editar_projetos");
  if (!guard.ok) return guard.response;

  const { id } = await ctx.params;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "JSON inválido" }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: "Parâmetros inválidos" }, { status: 400 });
  }

  const child = await prisma.project.findUnique({
    where: { id },
    select: {
      id: true,
      accountId: true,
      type: true,
      status: true,
      parentProjectId: true,
    },
  });
  if (
    !child ||
    child.accountId !== guard.accountId ||
    child.type !== PROJECT_TYPE
  ) {
    return Response.json({ error: "Projeto não encontrado." }, { status: 404 });
  }
  if (!child.parentProjectId) {
    return Response.json(
      { error: "Este projeto não tem pai pra puxar itens." },
      { status: 400 },
    );
  }
  if (child.status === "finalizada") {
    return Response.json(
      { error: "Projeto finalizado não pode receber itens." },
      { status: 400 },
    );
  }
  const parentProjectId = child.parentProjectId;

  const itemIds = [...new Set(parsed.data.itemIds)];
  // Carrega items + valida que todos pertencem ao pai (e portanto user).
  const items = await prisma.projectItem.findMany({
    where: { id: { in: itemIds }, projectId: parentProjectId },
    select: { id: true, sku: true, name: true },
  });
  if (items.length !== itemIds.length) {
    return Response.json(
      { error: "Item inválido na seleção." },
      { status: 400 },
    );
  }

  // Conflito: algum SKU já existe no destino (sub-projeto)?
  const collision = await prisma.projectItem.findMany({
    where: {
      projectId: child.id,
      sku: { in: items.map((i) => i.sku) },
    },
    select: { sku: true },
  });
  if (collision.length > 0) {
    return Response.json(
      {
        error: `SKU(s) já existe(m) no sub-projeto: ${collision.map((c) => c.sku).join(", ")}`,
      },
      { status: 409 },
    );
  }

  // Campanha viva linkada ao sub. Vai receber items via CampaignItem.
  const linkedCampaign = await prisma.campaign.findFirst({
    where: {
      projectId: child.id,
      accountId: guard.accountId,
      status: { notIn: ["finalizada"] },
    },
    select: {
      id: true,
      items: { select: { sku: true } },
    },
  });
  const existingCampaignSkus = new Set(
    linkedCampaign?.items.map((i) => i.sku) ?? [],
  );

  try {
    const result = await prisma.$transaction(async (tx) => {
      // Snapshot do tamanho do pai ANTES do pull. Determina se o pull vai
      // esvaziar o pai (consumo + renumeração).
      const parentItemsBefore = await tx.projectItem.count({
        where: { projectId: parentProjectId },
      });
      const willConsumeParent = itemIds.length === parentItemsBefore;

      // Pre-check de campanha viva no pai. Se vai consumir e o pai tem
      // campanha não-finalizada, abortar — usuário precisa finalizar antes.
      if (willConsumeParent) {
        const liveOnParent = await tx.campaign.findFirst({
          where: {
            projectId: parentProjectId,
            accountId: guard.accountId,
            status: { notIn: ["finalizada"] },
          },
          select: { id: true, name: true, status: true },
        });
        if (liveOnParent) {
          throw new ConflictError(
            `Pai tem campanha viva (${liveOnParent.name} · ${liveOnParent.status}). Finalize-a antes de esvaziar o pai.`,
          );
        }
      }

      // Move items.
      await tx.projectItem.updateMany({
        where: { id: { in: itemIds }, projectId: parentProjectId },
        data: { projectId: child.id },
      });

      // Adiciona à campanha viva do filho.
      let addedToCampaign = 0;
      if (linkedCampaign) {
        const toCreate = items.filter((i) => !existingCampaignSkus.has(i.sku));
        if (toCreate.length > 0) {
          await tx.campaignItem.createMany({
            data: toCreate.map((i) => ({
              campaignId: linkedCampaign.id,
              projectItemId: i.id,
              sku: i.sku,
              title: i.name || i.sku,
              salePrice: 0,
            })),
          });
          addedToCampaign = toCreate.length;
        }
      }

      // Consumo do pai + renumeração dos subs.
      let promoted: { id: string; name: string } | null = null;
      let renamed = 0;
      if (willConsumeParent) {
        const oldParent = await tx.project.findUnique({
          where: { id: parentProjectId },
          select: {
            id: true,
            name: true,
            children: {
              orderBy: { createdAt: "asc" },
              select: { id: true, name: true, createdAt: true },
            },
          },
        });
        if (!oldParent) {
          throw new ConflictError("Pai foi removido em paralelo.");
        }

        const [eldest, ...rest] = oldParent.children;
        if (!eldest) {
          // Sem filhos no pai? Não deveria acontecer (estamos rodando a partir
          // de um filho), mas defensivo: aborta consumo.
          throw new ConflictError(
            "Estado inconsistente: pai não tem filhos registrados.",
          );
        }

        // Re-linka campanhas finalizadas do pai antigo pro novo pai
        // (preserva histórico). Campanhas vivas já foram bloqueadas acima.
        await tx.campaign.updateMany({
          where: { projectId: oldParent.id },
          data: { projectId: eldest.id },
        });

        // Renomear o pai antigo pra placeholder único — evita colisão com o
        // unique (userId, type, name) quando promovemos o eldest pro nome dele.
        await tx.project.update({
          where: { id: oldParent.id },
          data: { name: `__purge_${oldParent.id}` },
        });

        // Promove o eldest: herda o nome do pai antigo, perde parentProjectId.
        await tx.project.update({
          where: { id: eldest.id },
          data: { name: oldParent.name, parentProjectId: null },
        });
        promoted = { id: eldest.id, name: oldParent.name };

        // Renumera os irmãos restantes. Regra: se o nome bate no padrão
        // `${oldParent.name} #N`, renomeia pra `${oldParent.name} #${seq}`
        // (seq começa em 2). Se for custom, preserva e só re-aponta o pai.
        const padraoRe = new RegExp(`^${escapeRegex(oldParent.name)} #\\d+$`);
        let seq = 2;
        for (const sib of rest) {
          const newName = padraoRe.test(sib.name)
            ? `${oldParent.name} #${seq}`
            : sib.name;
          seq++;
          await tx.project.update({
            where: { id: sib.id },
            data: { parentProjectId: eldest.id, name: newName },
          });
          renamed++;
        }

        // Hard delete do pai antigo. Cascade limpa ProjectItem (vazio) e
        // ProjectStatusLog. Campaign.projectId já re-apontado acima.
        await tx.project.delete({ where: { id: oldParent.id } });
      }

      return {
        moved: items.length,
        addedToCampaign,
        promoted,
        renamed,
      };
    });

    return Response.json({
      moved: result.moved,
      addedToCampaign: result.addedToCampaign,
      campaignId: linkedCampaign?.id ?? null,
      promoted: result.promoted,
      renamed: result.renamed,
    });
  } catch (err) {
    if (err instanceof ConflictError) {
      return Response.json({ error: err.message }, { status: 409 });
    }
    const message = err instanceof Error ? err.message : "Erro inesperado";
    if (message.includes("Unique") || message.includes("UNIQUE")) {
      return Response.json(
        {
          error: "Conflito de nome ao consumir o pai. Tente renomear projetos com nome igual ao pai e refazer.",
        },
        { status: 409 },
      );
    }
    return Response.json({ error: message }, { status: 500 });
  }
}
