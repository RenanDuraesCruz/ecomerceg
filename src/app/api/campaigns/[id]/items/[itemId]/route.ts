import { z } from "zod";

import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";

const patchSchema = z.object({
  sku: z.string().min(1).max(120).optional(),
  title: z.string().min(1).max(200).optional(),
  description: z.string().max(2000).optional().nullable(),
  salePrice: z.number().nonnegative().optional(),
  promoPrice: z.number().nonnegative().optional().nullable(),
  cost: z.number().nonnegative().optional().nullable(),
});

async function loadOwned(campaignId: string, itemId: string, userId: string) {
  const item = await prisma.campaignItem.findUnique({
    where: { id: itemId },
    select: {
      id: true,
      campaignId: true,
      campaign: { select: { userId: true } },
    },
  });
  if (!item || item.campaignId !== campaignId || item.campaign.userId !== userId) {
    return null;
  }
  return item;
}

export async function PATCH(
  request: Request,
  ctx: RouteContext<"/api/campaigns/[id]/items/[itemId]">,
) {
  const session = await auth();
  if (!session?.user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id: campaignId, itemId } = await ctx.params;
  const owned = await loadOwned(campaignId, itemId, session.user.id);
  if (!owned) {
    return Response.json({ error: "Item não encontrado." }, { status: 404 });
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

  const data: Parameters<typeof prisma.campaignItem.update>[0]["data"] = {};
  if (parsed.data.sku !== undefined) data.sku = parsed.data.sku.trim();
  if (parsed.data.title !== undefined) data.title = parsed.data.title.trim();
  if (parsed.data.description !== undefined)
    data.description = parsed.data.description?.trim() || null;
  if (parsed.data.salePrice !== undefined) data.salePrice = parsed.data.salePrice;
  if (parsed.data.promoPrice !== undefined) data.promoPrice = parsed.data.promoPrice;
  if (parsed.data.cost !== undefined) data.cost = parsed.data.cost;

  if (Object.keys(data).length === 0) {
    return Response.json({ error: "Nada pra atualizar" }, { status: 400 });
  }

  const item = await prisma.campaignItem.update({ where: { id: itemId }, data });
  return Response.json({ item });
}

export async function DELETE(
  _request: Request,
  ctx: RouteContext<"/api/campaigns/[id]/items/[itemId]">,
) {
  const session = await auth();
  if (!session?.user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id: campaignId, itemId } = await ctx.params;
  const owned = await loadOwned(campaignId, itemId, session.user.id);
  if (!owned) {
    return Response.json({ error: "Item não encontrado." }, { status: 404 });
  }

  await prisma.campaignItem.delete({ where: { id: itemId } });
  return Response.json({ deleted: true });
}
