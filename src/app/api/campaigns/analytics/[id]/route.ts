import { z } from "zod";

import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { isSellerRestricted, requireSessionWith } from "@/lib/account-scope";
import { MARKETPLACE_PROVIDERS } from "@/lib/integrations";
import {
  eachDayKeyInRange,
  endOfLocalDayFromKey,
  startOfLocalDayFromKey,
  toDateKey,
} from "@/lib/tz";

const SALE_STATUSES = new Set(["paid", "cancelled", "partially_refunded"]);

const querySchema = z.object({
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

export async function GET(
  request: Request,
  ctx: RouteContext<"/api/campaigns/analytics/[id]">,
) {
  const session = await auth();
  const guard = await requireSessionWith(session, "ver_campanhas");
  if (!guard.ok) return guard.response;

  const { id } = await ctx.params;
  const url = new URL(request.url);
  const parsed = querySchema.safeParse(Object.fromEntries(url.searchParams));
  if (!parsed.success) {
    return Response.json({ error: "Parâmetros inválidos" }, { status: 400 });
  }
  const from = startOfLocalDayFromKey(parsed.data.from);
  const to = endOfLocalDayFromKey(parsed.data.to);

  const campaign = await prisma.campaign.findUnique({
    where: { id },
    select: {
      accountId: true,
      items: { select: { sku: true } },
      sellers: { select: { sellerId: true } },
    },
  });
  if (!campaign || campaign.accountId !== guard.accountId) {
    return Response.json({ error: "Campanha não encontrada." }, { status: 404 });
  }
  if (isSellerRestricted(guard.user)) {
    const linked = guard.user.linkedSellerId;
    if (!linked || !campaign.sellers.some((s) => s.sellerId === linked)) {
      return Response.json({ error: "Campanha não encontrada." }, { status: 404 });
    }
  }

  const skus = Array.from(new Set(campaign.items.map((i) => i.sku)));
  const accounts = await prisma.integrationAccount.findMany({
    where: {
      accountId: guard.accountId,
      status: "CONNECTED",
      provider: { in: Array.from(MARKETPLACE_PROVIDERS) },
    },
    select: { id: true },
  });
  const accountIds = accounts.map((a) => a.id);

  const dayKeys = eachDayKeyInRange(from, to);
  const seriesByDay = new Map<
    string,
    { revenue: number; orders: number; units: number }
  >();
  for (const k of dayKeys) seriesByDay.set(k, { revenue: 0, orders: 0, units: 0 });

  if (skus.length === 0 || accountIds.length === 0) {
    return Response.json({
      items: [],
      series: dayKeys.map((d) => ({ date: d, revenue: 0, orders: 0, units: 0 })),
    });
  }

  const orderItems = await prisma.orderItem.findMany({
    where: {
      sku: { in: skus },
      order: {
        accountId: { in: accountIds },
        paidAt: { gte: from, lte: to },
      },
    },
    select: {
      sku: true,
      externalItemId: true,
      quantity: true,
      unitPrice: true,
      title: true,
      order: { select: { id: true, status: true, paidAt: true } },
    },
  });

  const valid = orderItems.filter(
    (oi): oi is typeof oi & { sku: string } =>
      oi.sku != null && SALE_STATUSES.has(oi.order.status),
  );

  type ItemAgg = {
    sku: string;
    title: string;
    externalItemId: string;
    revenue: number;
    units: number;
    orders: Set<string>;
  };
  const byItem = new Map<string, ItemAgg>();
  const ordersByDay = new Map<string, Set<string>>();
  for (const oi of valid) {
    const r = oi.unitPrice * oi.quantity;
    const item = byItem.get(oi.sku) ?? {
      sku: oi.sku,
      title: oi.title,
      externalItemId: oi.externalItemId,
      revenue: 0,
      units: 0,
      orders: new Set<string>(),
    };
    item.revenue += r;
    item.units += oi.quantity;
    item.orders.add(oi.order.id);
    byItem.set(oi.sku, item);

    if (!oi.order.paidAt) continue;
    const dayKey = toDateKey(oi.order.paidAt);
    const bucket = seriesByDay.get(dayKey);
    if (!bucket) continue;
    bucket.revenue += r;
    bucket.units += oi.quantity;
    const dayOrders = ordersByDay.get(dayKey) ?? new Set<string>();
    dayOrders.add(oi.order.id);
    ordersByDay.set(dayKey, dayOrders);
  }
  for (const [d, set] of ordersByDay) {
    const bucket = seriesByDay.get(d);
    if (bucket) bucket.orders = set.size;
  }

  // Batch lookup: thumbnails (MlItem) e visits (DailyItemMetric agregadas no
  // período) — 1 query cada, indexada por externalItemId.
  const externalItemIds = Array.from(
    new Set(Array.from(byItem.values()).map((a) => a.externalItemId)),
  );
  const thumbByItem = new Map<string, string | null>();
  const visitsByItem = new Map<string, number>();
  if (externalItemIds.length > 0) {
    const [mlItems, visitRows] = await Promise.all([
      prisma.mlItem.findMany({
        where: { accountId: { in: accountIds }, externalItemId: { in: externalItemIds } },
        select: { externalItemId: true, thumbnail: true },
      }),
      prisma.dailyItemMetric.findMany({
        where: {
          accountId: { in: accountIds },
          externalItemId: { in: externalItemIds },
          date: { gte: from, lte: to },
        },
        select: { externalItemId: true, visits: true },
      }),
    ]);
    for (const i of mlItems) {
      if (!thumbByItem.has(i.externalItemId) || (i.thumbnail && !thumbByItem.get(i.externalItemId))) {
        thumbByItem.set(i.externalItemId, i.thumbnail);
      }
    }
    for (const r of visitRows) {
      visitsByItem.set(
        r.externalItemId,
        (visitsByItem.get(r.externalItemId) ?? 0) + r.visits,
      );
    }
  }

  const items = Array.from(byItem.values())
    .map((a) => ({
      sku: a.sku,
      title: a.title,
      externalItemId: a.externalItemId,
      thumbnail: thumbByItem.get(a.externalItemId) ?? null,
      revenue: a.revenue,
      units: a.units,
      orders: a.orders.size,
      visits: visitsByItem.get(a.externalItemId) ?? 0,
    }))
    .sort((a, b) => b.revenue - a.revenue);

  const series = dayKeys.map((d) => ({
    date: d,
    ...seriesByDay.get(d)!,
  }));

  return Response.json({ items, series });
}
