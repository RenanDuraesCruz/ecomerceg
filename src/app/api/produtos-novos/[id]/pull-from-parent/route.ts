import { z } from "zod";

import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";

const PROJECT_TYPE = "PRODUTOS_NOVOS";

const bodySchema = z.object({
  itemIds: z.array(z.string()).min(1).max(500),
});

export async function POST(
  request: Request,
  ctx: RouteContext<"/api/produtos-novos/[id]/pull-from-parent">,
) {
  const session = await auth();
  if (!session?.user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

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
      userId: true,
      type: true,
      status: true,
      parentProjectId: true,
    },
  });
  if (
    !child ||
    child.userId !== session.user.id ||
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

  const itemIds = [...new Set(parsed.data.itemIds)];
  // Carrega items + valida que todos pertencem ao pai (e portanto user).
  const items = await prisma.projectItem.findMany({
    where: { id: { in: itemIds }, projectId: child.parentProjectId },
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
      userId: session.user.id,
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

  const result = await prisma.$transaction(async (tx) => {
    await tx.projectItem.updateMany({
      where: {
        id: { in: itemIds },
        projectId: child.parentProjectId!,
      },
      data: { projectId: child.id },
    });
    let addedToCampaign = 0;
    if (linkedCampaign) {
      const toCreate = items.filter((i) => !existingCampaignSkus.has(i.sku));
      if (toCreate.length > 0) {
        await tx.campaignItem.createMany({
          data: toCreate.map((i) => ({
            campaignId: linkedCampaign.id,
            sku: i.sku,
            title: i.name || i.sku,
            salePrice: 0,
          })),
        });
        addedToCampaign = toCreate.length;
      }
    }
    return { moved: items.length, addedToCampaign };
  });

  return Response.json({
    moved: result.moved,
    addedToCampaign: result.addedToCampaign,
    campaignId: linkedCampaign?.id ?? null,
  });
}
