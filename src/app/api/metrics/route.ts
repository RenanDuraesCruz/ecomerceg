import { z } from "zod";

import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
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
  compareFrom: z.string().optional(),
  compareTo: z.string().optional(),
  accountId: z.string().optional(),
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
  };
}

async function resolveAccountIds(opts: {
  userId: string;
  accountId?: string;
}): Promise<string[]> {
  const accountFilter: { userId: string; id?: string } = { userId: opts.userId };
  if (opts.accountId) accountFilter.id = opts.accountId;
  const accounts = await prisma.integrationAccount.findMany({
    where: accountFilter,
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
  }

  return Array.from(byDay.values());
}

// DailyMetric só tem rollup com sku=null. Pra filtrar por SKU, agregamos
// Order/OrderItem direto na janela e somamos visits por dia via
// DailyItemMetric dos externalItemIds que tem o SKU. grossSales aqui é
// unitPrice × quantity (sem frete) — o read-model account-level conta frete
// via Order.totalAmount, mas dá pra splitar entre items.
async function loadSeriesBySku(opts: {
  accountIds: string[];
  from: Date;
  to: Date;
  sku: string;
}): Promise<DailyPoint[]> {
  if (opts.accountIds.length === 0) {
    return synthesizeEmptySeries(opts.from, opts.to);
  }

  const orders = await prisma.order.findMany({
    where: {
      accountId: { in: opts.accountIds },
      paidAt: { gte: opts.from, lte: opts.to },
      items: { some: { sku: opts.sku } },
    },
    select: {
      id: true,
      status: true,
      paidAt: true,
      items: {
        where: { sku: opts.sku },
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
  }

  // Visits dos items que têm o SKU, da janela toda. Pode superestimar visits
  // pra esse SKU se o mesmo MLB tem múltiplas variações com SKUs diferentes —
  // a API ML não dá visits por variação. Sem alternativa.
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
  if (!session?.user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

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

  const accountIds = await resolveAccountIds({
    userId: session.user.id,
    accountId: parsed.data.accountId,
  });

  const sku = parsed.data.sku?.trim() || undefined;

  const series = sku
    ? await loadSeriesBySku({ accountIds, from, to, sku })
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
    compareSeries = sku
      ? await loadSeriesBySku({ accountIds, from: cFrom, to: cTo, sku })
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
