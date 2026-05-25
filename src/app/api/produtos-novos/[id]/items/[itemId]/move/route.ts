import { z } from "zod";

import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { requireSessionWith } from "@/lib/account-scope";

const PROJECT_TYPE = "PRODUTOS_NOVOS";

const bodySchema = z.object({
  destinationProjectId: z.string().min(1),
});

export async function POST(
  request: Request,
  ctx: RouteContext<"/api/produtos-novos/[id]/items/[itemId]/move">,
) {
  const session = await auth();
  const guard = await requireSessionWith(session, "editar_projetos");
  if (!guard.ok) return guard.response;

  const { id, itemId } = await ctx.params;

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
  const { destinationProjectId } = parsed.data;

  if (destinationProjectId === id) {
    return Response.json(
      { error: "Destino igual à origem." },
      { status: 400 },
    );
  }

  const item = await prisma.projectItem.findUnique({
    where: { id: itemId },
    select: {
      id: true,
      sku: true,
      name: true,
      projectId: true,
      project: { select: { accountId: true, type: true } },
    },
  });
  if (
    !item ||
    item.projectId !== id ||
    item.project.accountId !== guard.accountId ||
    item.project.type !== PROJECT_TYPE
  ) {
    return Response.json({ error: "Item não encontrado." }, { status: 404 });
  }

  const destination = await prisma.project.findUnique({
    where: { id: destinationProjectId },
    select: { id: true, accountId: true, type: true },
  });
  if (
    !destination ||
    destination.accountId !== guard.accountId ||
    destination.type !== PROJECT_TYPE
  ) {
    return Response.json(
      { error: "Projeto de destino inválido." },
      { status: 404 },
    );
  }

  // Conflito: já existe SKU no destino.
  const collision = await prisma.projectItem.findUnique({
    where: { projectId_sku: { projectId: destination.id, sku: item.sku } },
    select: { id: true },
  });
  if (collision) {
    return Response.json(
      { error: "SKU já existe no projeto de destino." },
      { status: 409 },
    );
  }

  // Procura campanha viva linkada ao destino — se existir, item entra como
  // CampaignItem também. "Viva" = status != finalizada (revisão ainda permite
  // ajuste, mas se o usuário não quiser, basta mudar pra notIn aqui).
  const linkedCampaign = await prisma.campaign.findFirst({
    where: {
      projectId: destination.id,
      accountId: guard.accountId,
      status: { notIn: ["finalizada"] },
    },
    select: {
      id: true,
      name: true,
      items: { where: { sku: item.sku }, select: { id: true } },
    },
  });

  const result = await prisma.$transaction(async (tx) => {
    await tx.projectItem.update({
      where: { id: item.id },
      data: { projectId: destination.id },
    });
    let addedToCampaign = false;
    if (linkedCampaign && linkedCampaign.items.length === 0) {
      await tx.campaignItem.create({
        data: {
          campaignId: linkedCampaign.id,
          projectItemId: item.id,
          sku: item.sku,
          title: item.name || item.sku,
          salePrice: 0,
        },
      });
      addedToCampaign = true;
    }
    return { addedToCampaign };
  });

  return Response.json({
    moved: true,
    addedToCampaign: result.addedToCampaign,
    campaign: linkedCampaign
      ? { id: linkedCampaign.id, name: linkedCampaign.name }
      : null,
  });
}
