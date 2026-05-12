import { z } from "zod";

import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { endOfLocalDayFromKey, startOfLocalDayFromKey } from "@/lib/tz";

// Mesma regra do sync ML: cancelled e partially_refunded entram na receita
// bruta (igual painel ML, igual /api/metrics). Mantém consistência com a
// Análise Geral de Anúncios.
const SALE_STATUSES = new Set(["paid", "cancelled", "partially_refunded"]);

const querySchema = z.object({
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

type CampaignKpis = {
  revenue: number;
  units: number;
  ordersCount: number;
  visits: number;
  conversion: number | null;
  realizedMargin: number | null;
  plannedMargin: number | null;
  topSku: { sku: string; title: string; revenue: number } | null;
};

function computePlannedMargin(
  items: Array<{ salePrice: number; cost: number | null }>,
): number | null {
  let salePriceSum = 0;
  let costSum = 0;
  for (const i of items) {
    if (i.cost == null) continue;
    salePriceSum += i.salePrice;
    costSum += i.cost;
  }
  if (salePriceSum <= 0) return null;
  return (salePriceSum - costSum) / salePriceSum;
}

export async function GET(request: Request) {
  const session = await auth();
  if (!session?.user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const url = new URL(request.url);
  const parsed = querySchema.safeParse(Object.fromEntries(url.searchParams));
  if (!parsed.success) {
    return Response.json({ error: "Parâmetros inválidos" }, { status: 400 });
  }
  const from = startOfLocalDayFromKey(parsed.data.from);
  const to = endOfLocalDayFromKey(parsed.data.to);

  const [campaigns, accounts] = await Promise.all([
    prisma.campaign.findMany({
      where: { userId: session.user.id },
      select: {
        id: true,
        items: { select: { sku: true, cost: true, salePrice: true } },
      },
    }),
    prisma.integrationAccount.findMany({
      where: { userId: session.user.id, status: "CONNECTED" },
      select: { id: true },
    }),
  ]);

  const accountIds = accounts.map((a) => a.id);
  const allSkus = Array.from(
    new Set(campaigns.flatMap((c) => c.items.map((i) => i.sku))),
  );

  if (allSkus.length === 0 || accountIds.length === 0) {
    return Response.json({
      kpis: Object.fromEntries(
        campaigns.map((c) => [
          c.id,
          {
            revenue: 0,
            units: 0,
            ordersCount: 0,
            visits: 0,
            conversion: null,
            realizedMargin: null,
            plannedMargin: computePlannedMargin(c.items),
            topSku: null,
          } as CampaignKpis,
        ]),
      ),
    });
  }

  // Um único query pega TODOS os OrderItems relevantes; agrupamos por campanha
  // depois.
  const orderItems = await prisma.orderItem.findMany({
    where: {
      sku: { in: allSkus },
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
      order: { select: { id: true, status: true } },
    },
  });

  // Filter + narrow sku (schema permite null em OrderItem mas o filtro já
  // garante non-null aqui).
  const valid = orderItems.filter(
    (oi): oi is typeof oi & { sku: string } =>
      oi.sku != null && SALE_STATUSES.has(oi.order.status),
  );

  // Visitas: pega todos os externalItemIds que casam, busca DailyItemMetric.
  const allExternalItemIds = Array.from(
    new Set(valid.map((oi) => oi.externalItemId)),
  );
  const visitsByItem = new Map<string, number>();
  if (allExternalItemIds.length > 0) {
    const vrows = await prisma.dailyItemMetric.findMany({
      where: {
        accountId: { in: accountIds },
        externalItemId: { in: allExternalItemIds },
        date: { gte: from, lte: to },
      },
      select: { externalItemId: true, visits: true },
    });
    for (const r of vrows) {
      visitsByItem.set(
        r.externalItemId,
        (visitsByItem.get(r.externalItemId) ?? 0) + r.visits,
      );
    }
  }

  const result: Record<string, CampaignKpis> = {};
  for (const c of campaigns) {
    const skuSet = new Set(c.items.map((i) => i.sku));
    const matching = valid.filter((oi) => skuSet.has(oi.sku));

    let revenue = 0;
    let units = 0;
    const orderIds = new Set<string>();
    const skuAgg = new Map<string, { revenue: number; title: string }>();
    const externalItemIds = new Set<string>();
    for (const oi of matching) {
      const r = oi.unitPrice * oi.quantity;
      revenue += r;
      units += oi.quantity;
      orderIds.add(oi.order.id);
      const entry = skuAgg.get(oi.sku);
      if (entry) entry.revenue += r;
      else skuAgg.set(oi.sku, { revenue: r, title: oi.title });
      externalItemIds.add(oi.externalItemId);
    }

    let visits = 0;
    for (const eid of externalItemIds) {
      visits += visitsByItem.get(eid) ?? 0;
    }

    // Margem realizada: weighted por receita, só os items com cost cadastrado.
    const costBySku = new Map<string, number>();
    for (const i of c.items) {
      if (i.cost != null) costBySku.set(i.sku, i.cost);
    }
    let revenueWithCost = 0;
    let costTotal = 0;
    for (const oi of matching) {
      const cost = costBySku.get(oi.sku);
      if (cost == null) continue;
      revenueWithCost += oi.unitPrice * oi.quantity;
      costTotal += cost * oi.quantity;
    }
    const realizedMargin =
      revenueWithCost > 0 ? (revenueWithCost - costTotal) / revenueWithCost : null;

    let topSkuKey: string | null = null;
    let topRevenue = 0;
    for (const [sku, agg] of skuAgg) {
      if (agg.revenue > topRevenue) {
        topRevenue = agg.revenue;
        topSkuKey = sku;
      }
    }
    const topSku = topSkuKey
      ? {
          sku: topSkuKey,
          title: skuAgg.get(topSkuKey)!.title,
          revenue: skuAgg.get(topSkuKey)!.revenue,
        }
      : null;

    result[c.id] = {
      revenue,
      units,
      ordersCount: orderIds.size,
      visits,
      conversion: visits > 0 ? orderIds.size / visits : null,
      realizedMargin,
      plannedMargin: computePlannedMargin(c.items),
      topSku,
    };
  }

  return Response.json({ kpis: result });
}
