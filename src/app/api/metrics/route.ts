import { z } from "zod";

import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { requireSessionWith, isSellerRestricted, sellerScopeCampaignIds } from "@/lib/account-scope";
import { MARKETPLACE_PROVIDERS } from "@/lib/integrations";
import {
  pointWithDerived,
  totalsFromSeries,
  type DailyPoint,
} from "@/lib/metrics";
import {
  eachDayKeyInRange,
  endOfLocalDayFromKey,
  startOfLocalDayFromKey,
  toDateKey,
} from "@/lib/tz";

const querySchema = z.object({
  from: z.string(),
  to: z.string(),
  sku: z.string().optional(),
  campaignId: z.string().optional(),
  compareFrom: z.string().optional(),
  compareTo: z.string().optional(),
  accountId: z.string().optional(),
  sellerId: z.string().optional(),
});

const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

function parseDateKey(value: string, kind: "start" | "end"): Date {
  if (!DATE_KEY_RE.test(value)) {
    // Aceita ISO completo só pra retro-compat com clients que ainda mandem;
    // caímos no caminho instante puro e ancoramos no dia local que ele cair.
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) throw new Error(`Invalid date: ${value}`);
    return kind === "start"
      ? startOfLocalDayFromKey(toDateKey(d))
      : endOfLocalDayFromKey(toDateKey(d));
  }
  return kind === "start"
    ? startOfLocalDayFromKey(value)
    : endOfLocalDayFromKey(value);
}

function emptyPoint(date: string): DailyPoint {
  return {
    date,
    grossSales: 0,
    unitsSold: 0,
    ordersCount: 0,
    visits: 0,
    cancelledSales: 0,
    cancelledOrdersCount: 0,
    partiallyRefundedSales: 0,
    partiallyRefundedOrdersCount: 0,
  };
}

function parseCsv(value: string | undefined): string[] | undefined {
  if (!value) return undefined;
  const parts = value.split(",").map((s) => s.trim()).filter(Boolean);
  return parts.length > 0 ? parts : undefined;
}

async function resolveAccountIds(opts: {
  accountId: string;
  accountIds?: string[];
  sellerIds?: string[];
}): Promise<string[]> {
  const where: {
    accountId: string;
    provider: { in: string[] };
    id?: { in: string[] };
    responsibleSellerId?: { in: string[] };
  } = {
    accountId: opts.accountId,
    // Métricas só fazem sentido pra marketplaces (geram pedidos). ERPs (Tiny)
    // são fonte de catálogo, não de vendas — excluídos das queries.
    provider: { in: Array.from(MARKETPLACE_PROVIDERS) },
  };
  if (opts.accountIds?.length) where.id = { in: opts.accountIds };
  if (opts.sellerIds?.length)
    where.responsibleSellerId = { in: opts.sellerIds };
  const accounts = await prisma.integrationAccount.findMany({
    where,
    select: { id: true },
  });
  return accounts.map((a) => a.id);
}

async function loadSeries(opts: {
  accountIds: string[];
  from: Date;
  to: Date;
}): Promise<DailyPoint[]> {
  if (opts.accountIds.length === 0) {
    return synthesizeEmptySeries(opts.from, opts.to);
  }

  const rows = await prisma.dailyMetric.findMany({
    where: {
      accountId: { in: opts.accountIds },
      date: { gte: opts.from, lte: opts.to },
      sku: null,
    },
    orderBy: { date: "asc" },
  });

  // Aggregate across accounts per local-day key.
  const byDay = new Map<string, DailyPoint>();
  for (const key of eachDayKeyInRange(opts.from, opts.to)) {
    byDay.set(key, emptyPoint(key));
  }

  for (const row of rows) {
    const key = toDateKey(row.date);
    const point = byDay.get(key);
    if (!point) continue;
    point.grossSales += row.grossSales;
    point.unitsSold += row.unitsSold;
    point.ordersCount += row.ordersCount;
    point.visits += row.visits;
    point.cancelledSales += row.cancelledSales;
    point.cancelledOrdersCount += row.cancelledOrdersCount;
    point.partiallyRefundedSales += row.partiallyRefundedSales;
    point.partiallyRefundedOrdersCount += row.partiallyRefundedOrdersCount;
  }

  return Array.from(byDay.values());
}

// DailyMetric só tem rollup com sku=null. Pra filtrar por SKU(s) ou campanha,
// agregamos Order/OrderItem direto na janela e somamos visits por dia via
// DailyItemMetric dos externalItemIds que tem aqueles SKUs. grossSales aqui é
// unitPrice × quantity (sem frete) — o read-model account-level conta frete
// via Order.totalAmount, mas dá pra splitar entre items.
async function loadSeriesBySkus(opts: {
  accountIds: string[];
  from: Date;
  to: Date;
  skus: string[];
}): Promise<DailyPoint[]> {
  if (opts.accountIds.length === 0 || opts.skus.length === 0) {
    return synthesizeEmptySeries(opts.from, opts.to);
  }

  const orders = await prisma.order.findMany({
    where: {
      accountId: { in: opts.accountIds },
      paidAt: { gte: opts.from, lte: opts.to },
      items: { some: { sku: { in: opts.skus } } },
    },
    select: {
      id: true,
      status: true,
      paidAt: true,
      items: {
        where: { sku: { in: opts.skus } },
        select: { externalItemId: true, quantity: true, unitPrice: true },
      },
    },
  });

  const byDay = new Map<string, DailyPoint>();
  for (const key of eachDayKeyInRange(opts.from, opts.to)) {
    byDay.set(key, emptyPoint(key));
  }

  const externalItemIds = new Set<string>();
  for (const order of orders) {
    if (!order.paidAt) continue;
    const key = toDateKey(order.paidAt);
    const point = byDay.get(key);
    if (!point) continue;
    let orderGross = 0;
    let orderUnits = 0;
    for (const item of order.items) {
      orderGross += item.unitPrice * item.quantity;
      orderUnits += item.quantity;
      externalItemIds.add(item.externalItemId);
    }
    point.grossSales += orderGross;
    point.unitsSold += orderUnits;
    point.ordersCount += 1;
    if (order.status === "cancelled") {
      point.cancelledSales += orderGross;
      point.cancelledOrdersCount += 1;
    }
    if (order.status === "partially_refunded") {
      point.partiallyRefundedSales += orderGross;
      point.partiallyRefundedOrdersCount += 1;
    }
  }

  // Visits dos items que têm um dos SKUs, da janela toda. Pode superestimar
  // visits pra esse subset se o mesmo MLB tem múltiplas variações com SKUs
  // diferentes — a API ML não dá visits por variação. Sem alternativa.
  if (externalItemIds.size > 0) {
    const visitRows = await prisma.dailyItemMetric.findMany({
      where: {
        accountId: { in: opts.accountIds },
        date: { gte: opts.from, lte: opts.to },
        externalItemId: { in: Array.from(externalItemIds) },
      },
      select: { date: true, visits: true },
    });
    for (const row of visitRows) {
      const key = toDateKey(row.date);
      const point = byDay.get(key);
      if (!point) continue;
      point.visits += row.visits;
    }
  }

  return Array.from(byDay.values());
}

function synthesizeEmptySeries(from: Date, to: Date): DailyPoint[] {
  return eachDayKeyInRange(from, to).map((key) => emptyPoint(key));
}

export async function GET(request: Request) {
  const session = await auth();
  const guard = await requireSessionWith(session, "ver_dashboard_vendas");
  if (!guard.ok) return guard.response;

  const url = new URL(request.url);
  const parsed = querySchema.safeParse(Object.fromEntries(url.searchParams));
  if (!parsed.success) {
    return Response.json({ error: "Parâmetros inválidos" }, { status: 400 });
  }

  let from: Date;
  let to: Date;
  try {
    from = parseDateKey(parsed.data.from, "start");
    to = parseDateKey(parsed.data.to, "end");
  } catch {
    return Response.json({ error: "Datas inválidas" }, { status: 400 });
  }

  // Aplica restrição "restrito_ao_proprio_vendedor": força sellerIds pra
  // [linkedSellerId] e ignora qualquer sellerId que o cliente tenha mandado.
  let sellerIds = parseCsv(parsed.data.sellerId);
  if (isSellerRestricted(guard.user)) {
    if (!guard.user.linkedSellerId) {
      // Fail-safe: sem seller vinculado, não retorna nada.
      return Response.json({ series: [], totals: null, compareSeries: null, compareTotals: null });
    }
    sellerIds = [guard.user.linkedSellerId];
  }

  const accountIds = await resolveAccountIds({
    accountId: guard.accountId,
    accountIds: parseCsv(parsed.data.accountId),
    sellerIds,
  });

  const sku = parsed.data.sku?.trim() || undefined;
  const campaignIds = parseCsv(parsed.data.campaignId);

  // Resolve lista de SKUs efetiva. Multi-select de campanhas → união de SKUs
  // de todas as campanhas selecionadas. Se sku= também vem, interseção. Aplica
  // restrição de seller também: se restrito, só campanhas do linkedSeller.
  let skuFilter: string[] | null = null;
  const allowedCampaignIds = await sellerScopeCampaignIds(guard.user, prisma);
  let effectiveCampaignIds = campaignIds;
  if (allowedCampaignIds !== null) {
    if (effectiveCampaignIds) {
      effectiveCampaignIds = effectiveCampaignIds.filter((id) => allowedCampaignIds.includes(id));
      if (effectiveCampaignIds.length === 0) {
        return Response.json({ series: [], totals: null, compareSeries: null, compareTotals: null });
      }
    } else {
      effectiveCampaignIds = allowedCampaignIds;
    }
  }
  if (effectiveCampaignIds && effectiveCampaignIds.length > 0) {
    const campaigns = await prisma.campaign.findMany({
      where: { id: { in: effectiveCampaignIds }, accountId: guard.accountId },
      select: { id: true, items: { select: { sku: true } } },
    });
    // Se restrito, allowedCampaignIds já garante o subset — não 404 nesse caso.
    if (!allowedCampaignIds && campaigns.length !== effectiveCampaignIds.length) {
      return Response.json({ error: "Campanha não encontrada." }, { status: 404 });
    }
    const campaignSkus = new Set<string>();
    for (const c of campaigns) for (const i of c.items) campaignSkus.add(i.sku);
    skuFilter = sku
      ? Array.from(campaignSkus).filter((s) => s === sku)
      : Array.from(campaignSkus);
  } else if (sku) {
    skuFilter = [sku];
  }

  const series = skuFilter
    ? await loadSeriesBySkus({ accountIds, from, to, skus: skuFilter })
    : await loadSeries({ accountIds, from, to });
  const totals = totalsFromSeries(series);

  let compareSeries: DailyPoint[] | null = null;
  let compareTotals: ReturnType<typeof totalsFromSeries> | null = null;
  if (parsed.data.compareFrom && parsed.data.compareTo) {
    let cFrom: Date;
    let cTo: Date;
    try {
      cFrom = parseDateKey(parsed.data.compareFrom, "start");
      cTo = parseDateKey(parsed.data.compareTo, "end");
    } catch {
      return Response.json({ error: "Datas inválidas" }, { status: 400 });
    }
    compareSeries = skuFilter
      ? await loadSeriesBySkus({ accountIds, from: cFrom, to: cTo, skus: skuFilter })
      : await loadSeries({ accountIds, from: cFrom, to: cTo });
    compareTotals = totalsFromSeries(compareSeries);
  }

  return Response.json({
    series: series.map(pointWithDerived),
    totals,
    compareSeries: compareSeries?.map(pointWithDerived) ?? null,
    compareTotals,
  });
}
