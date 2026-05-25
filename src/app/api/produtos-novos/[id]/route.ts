import { z } from "zod";

import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { requireSessionWith } from "@/lib/account-scope";
import { PROJECT_STATUSES } from "@/lib/projects";

const PROJECT_TYPE = "PRODUTOS_NOVOS";

const patchSchema = z.object({
  name: z.string().min(1).max(120).optional(),
  status: z.enum(PROJECT_STATUSES).optional(),
});

export async function GET(
  _request: Request,
  ctx: RouteContext<"/api/produtos-novos/[id]">,
) {
  const session = await auth();
  const guard = await requireSessionWith(session, "ver_projetos");
  if (!guard.ok) return guard.response;

  const { id } = await ctx.params;
  const project = await prisma.project.findUnique({
    where: { id },
    include: {
      items: { orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] },
      statusLogs: { orderBy: { enteredAt: "asc" } },
      parent: { select: { id: true, name: true } },
    },
  });
  if (
    !project ||
    project.accountId !== guard.accountId ||
    project.type !== PROJECT_TYPE
  ) {
    return Response.json({ error: "Projeto não encontrado." }, { status: 404 });
  }

  // Campanha vinculada (mais recente). Linkado via Campaign.projectId.
  const linkedCampaign = await prisma.campaign.findFirst({
    where: { projectId: id, accountId: guard.accountId },
    orderBy: { createdAt: "desc" },
    select: { id: true, name: true, status: true },
  });

  // Cruza SKUs com outros projetos Produtos Novos + campanhas da Account pra
  // montar "Também em". Cada entry vira link clicável pra rota certa.
  const skus = project.items.map((i) => i.sku);
  const alsoInBySku = new Map<
    string,
    { kind: "project" | "campaign"; id: string; name: string }[]
  >();
  if (skus.length > 0) {
    const [otherProjectItems, campaignItems] = await Promise.all([
      prisma.projectItem.findMany({
        where: {
          sku: { in: skus },
          projectId: { not: id },
          project: { accountId: guard.accountId, type: PROJECT_TYPE },
        },
        select: { sku: true, project: { select: { id: true, name: true } } },
      }),
      prisma.campaignItem.findMany({
        where: {
          sku: { in: skus },
          campaign: { accountId: guard.accountId },
        },
        select: { sku: true, campaign: { select: { id: true, name: true } } },
      }),
    ]);
    for (const o of otherProjectItems) {
      const list = alsoInBySku.get(o.sku) ?? [];
      list.push({ kind: "project", id: o.project.id, name: o.project.name });
      alsoInBySku.set(o.sku, list);
    }
    for (const c of campaignItems) {
      const list = alsoInBySku.get(c.sku) ?? [];
      list.push({ kind: "campaign", id: c.campaign.id, name: c.campaign.name });
      alsoInBySku.set(c.sku, list);
    }
  }

  return Response.json({
    project: {
      id: project.id,
      name: project.name,
      status: project.status,
      statusChangedAt: project.statusChangedAt.toISOString(),
      createdAt: project.createdAt.toISOString(),
      parentProjectId: project.parentProjectId,
      parentName: project.parent?.name ?? null,
      linkedCampaign: linkedCampaign
        ? {
            id: linkedCampaign.id,
            name: linkedCampaign.name,
            status: linkedCampaign.status,
          }
        : null,
      items: project.items.map((i) => ({
        id: i.id,
        sku: i.sku,
        name: i.name,
        createdAt: i.createdAt.toISOString(),
        alsoIn: alsoInBySku.get(i.sku) ?? [],
      })),
      statusLogs: project.statusLogs.map((l) => ({
        status: l.status,
        enteredAt: l.enteredAt.toISOString(),
        note: l.note,
      })),
    },
  });
}

export async function PATCH(
  request: Request,
  ctx: RouteContext<"/api/produtos-novos/[id]">,
) {
  const session = await auth();
  const guard = await requireSessionWith(session, "editar_projetos");
  if (!guard.ok) return guard.response;

  const { id } = await ctx.params;
  const existing = await prisma.project.findUnique({
    where: { id },
    select: { id: true, accountId: true, type: true, status: true },
  });
  if (
    !existing ||
    existing.accountId !== guard.accountId ||
    existing.type !== PROJECT_TYPE
  ) {
    return Response.json({ error: "Projeto não encontrado." }, { status: 404 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "JSON inválido" }, { status: 400 });
  }
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: "Parâmetros inválidos" }, { status: 400 });
  }

  const data: Parameters<typeof prisma.project.update>[0]["data"] = {};
  if (parsed.data.name !== undefined) data.name = parsed.data.name.trim();
  const statusChanged =
    parsed.data.status !== undefined && parsed.data.status !== existing.status;
  if (parsed.data.status !== undefined) {
    data.status = parsed.data.status;
    if (statusChanged) data.statusChangedAt = new Date();
  }
  if (Object.keys(data).length === 0) {
    return Response.json({ error: "Nada pra atualizar" }, { status: 400 });
  }

  try {
    await prisma.$transaction(async (tx) => {
      await tx.project.update({ where: { id }, data });
      if (statusChanged && parsed.data.status) {
        await tx.projectStatusLog.create({
          data: { projectId: id, status: parsed.data.status },
        });
      }
    });
    return Response.json({ updated: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erro inesperado";
    if (message.includes("Unique") || message.includes("UNIQUE")) {
      return Response.json(
        { error: "Já existe um projeto com esse nome." },
        { status: 409 },
      );
    }
    return Response.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(
  _request: Request,
  ctx: RouteContext<"/api/produtos-novos/[id]">,
) {
  const session = await auth();
  const guard = await requireSessionWith(session, "editar_projetos");
  if (!guard.ok) return guard.response;

  const { id } = await ctx.params;
  const existing = await prisma.project.findUnique({
    where: { id },
    select: {
      id: true,
      accountId: true,
      type: true,
      _count: { select: { children: true, campaigns: true } },
    },
  });
  if (
    !existing ||
    existing.accountId !== guard.accountId ||
    existing.type !== PROJECT_TYPE
  ) {
    return Response.json({ error: "Projeto não encontrado." }, { status: 404 });
  }

  // Bloqueia exclusão se houver sub-projetos ou campanhas vinculadas. Cascade
  // do schema apagaria os children (e Campaign.projectId viraria NULL via
  // SetNull) — perda de histórico. Forçar o usuário a tratar antes evita isso.
  if (existing._count.children > 0 || existing._count.campaigns > 0) {
    const parts: string[] = [];
    if (existing._count.children > 0) {
      parts.push(
        `${existing._count.children} sub-projeto${existing._count.children === 1 ? "" : "s"}`,
      );
    }
    if (existing._count.campaigns > 0) {
      parts.push(
        `${existing._count.campaigns} campanha${existing._count.campaigns === 1 ? "" : "s"} vinculada${existing._count.campaigns === 1 ? "" : "s"}`,
      );
    }
    return Response.json(
      {
        error: `Não dá pra excluir: projeto tem ${parts.join(" e ")}. Remova ou re-vincule antes.`,
        blockedBy: {
          children: existing._count.children,
          campaigns: existing._count.campaigns,
        },
      },
      { status: 409 },
    );
  }

  await prisma.project.delete({ where: { id } });
  return Response.json({ deleted: true });
}
