import { z } from "zod";

import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { CAMPAIGN_STATUSES, type CampaignStatus } from "@/lib/campaigns";

const itemInputSchema = z.object({
  sku: z.string().min(1).max(120),
  title: z.string().min(1).max(200),
  description: z.string().max(2000).optional().nullable(),
  salePrice: z.number().nonnegative(),
  promoPrice: z.number().nonnegative().optional().nullable(),
  cost: z.number().nonnegative().optional().nullable(),
});

const createSchema = z.object({
  name: z.string().min(1).max(120),
  productFamily: z.string().max(120).optional().nullable(),
  status: z.enum(CAMPAIGN_STATUSES).optional(),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  notes: z.string().max(4000).optional().nullable(),
  sellerIds: z.array(z.string()).default([]),
  items: z.array(itemInputSchema).default([]),
});

function parseDateKey(value: string): Date {
  // YYYY-MM-DD treated as UTC midnight. Storage is timezone-naïve at the
  // schema level — campaigns são "dia inteiro" e não dependem de hora.
  return new Date(`${value}T00:00:00.000Z`);
}

export async function GET(request: Request) {
  const session = await auth();
  if (!session?.user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const url = new URL(request.url);
  const statusParam = url.searchParams.get("status");
  const statusFilter =
    statusParam && (CAMPAIGN_STATUSES as readonly string[]).includes(statusParam)
      ? (statusParam as CampaignStatus)
      : undefined;

  const campaigns = await prisma.campaign.findMany({
    where: {
      userId: session.user.id,
      ...(statusFilter ? { status: statusFilter } : {}),
    },
    orderBy: { startDate: "desc" },
    include: {
      sellers: { include: { seller: { select: { id: true, name: true, active: true } } } },
      _count: { select: { items: true } },
    },
  });

  return Response.json({
    campaigns: campaigns.map((c) => ({
      id: c.id,
      name: c.name,
      productFamily: c.productFamily,
      status: c.status,
      startDate: c.startDate.toISOString().slice(0, 10),
      endDate: c.endDate?.toISOString().slice(0, 10) ?? null,
      statusChangedAt: c.statusChangedAt.toISOString(),
      lastAnalyzedAt: c.lastAnalyzedAt?.toISOString() ?? null,
      notes: c.notes,
      itemsCount: c._count.items,
      sellers: c.sellers.map((s) => ({
        id: s.seller.id,
        name: s.seller.name,
        active: s.seller.active,
      })),
    })),
  });
}

export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "JSON inválido" }, { status: 400 });
  }
  const parsed = createSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: "Parâmetros inválidos" }, { status: 400 });
  }

  const startDate = parseDateKey(parsed.data.startDate);
  const endDate = parsed.data.endDate ? parseDateKey(parsed.data.endDate) : null;
  if (endDate && endDate < startDate) {
    return Response.json({ error: "Data fim antes da data início." }, { status: 400 });
  }

  // Valida sellerIds — só vendedores ativos do user.
  if (parsed.data.sellerIds.length > 0) {
    const found = await prisma.seller.findMany({
      where: {
        id: { in: parsed.data.sellerIds },
        userId: session.user.id,
        active: true,
      },
      select: { id: true },
    });
    if (found.length !== parsed.data.sellerIds.length) {
      return Response.json({ error: "Vendedor inválido na lista." }, { status: 400 });
    }
  }

  const initialStatus = parsed.data.status ?? "em_andamento";
  const campaign = await prisma.campaign.create({
    data: {
      userId: session.user.id,
      name: parsed.data.name.trim(),
      productFamily: parsed.data.productFamily?.trim() || null,
      status: initialStatus,
      startDate,
      endDate,
      notes: parsed.data.notes?.trim() || null,
      sellers: {
        create: parsed.data.sellerIds.map((sellerId) => ({ sellerId })),
      },
      items: {
        create: parsed.data.items.map((i) => ({
          sku: i.sku.trim(),
          title: i.title.trim(),
          description: i.description?.trim() || null,
          salePrice: i.salePrice,
          promoPrice: i.promoPrice ?? null,
          cost: i.cost ?? null,
        })),
      },
      statusLogs: {
        create: { status: initialStatus },
      },
    },
    select: { id: true },
  });

  return Response.json({ campaign: { id: campaign.id } });
}
