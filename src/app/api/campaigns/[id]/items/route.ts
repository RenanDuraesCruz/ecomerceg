import { z } from "zod";

import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { requireSessionWith } from "@/lib/account-scope";

const itemSchema = z.object({
  sku: z.string().min(1).max(120),
  title: z.string().min(1).max(200),
  description: z.string().max(2000).optional().nullable(),
  salePrice: z.number().nonnegative(),
  promoPrice: z.number().nonnegative().optional().nullable(),
  cost: z.number().nonnegative().optional().nullable(),
});

export async function POST(request: Request, ctx: RouteContext<"/api/campaigns/[id]/items">) {
  const session = await auth();
  const guard = await requireSessionWith(session, "editar_campanha");
  if (!guard.ok) return guard.response;

  const { id: campaignId } = await ctx.params;
  const campaign = await prisma.campaign.findUnique({
    where: { id: campaignId },
    select: { id: true, accountId: true },
  });
  if (!campaign || campaign.accountId !== guard.accountId) {
    return Response.json({ error: "Campanha não encontrada." }, { status: 404 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "JSON inválido" }, { status: 400 });
  }
  const parsed = itemSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: "Parâmetros inválidos" }, { status: 400 });
  }

  const item = await prisma.campaignItem.create({
    data: {
      campaignId,
      sku: parsed.data.sku.trim(),
      title: parsed.data.title.trim(),
      description: parsed.data.description?.trim() || null,
      salePrice: parsed.data.salePrice,
      promoPrice: parsed.data.promoPrice ?? null,
      cost: parsed.data.cost ?? null,
    },
  });

  return Response.json({ item });
}
