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

async function loadSeries(opts: {
  userId: string;
  from: Date;
  to: Date;
  sku?: string;
  accountId?: string;
}): Promise<DailyPoint[]> {
  const accountFilter: { userId: string; id?: string } = { userId: opts.userId };
  if (opts.accountId) accountFilter.id = opts.accountId;

  const accounts = await prisma.integrationAccount.findMany({
    where: accountFilter,
    select: { id: true },
  });
  if (accounts.length === 0) {
    return synthesizeEmptySeries(opts.from, opts.to);
  }

  const rows = await prisma.dailyMetric.findMany({
    where: {
      accountId: { in: accounts.map((a) => a.id) },
      date: { gte: opts.from, lte: opts.to },
      ...(opts.sku ? { sku: opts.sku } : { sku: null }),
    },
    orderBy: { date: "asc" },
  });

  // Aggregate across accounts per local-day key.
  const byDay = new Map<string, DailyPoint>();
  for (const key of eachDayKeyInRange(opts.from, opts.to)) {
    byDay.set(key, {
      date: key,
      grossSales: 0,
      unitsSold: 0,
      ordersCount: 0,
      visits: 0,
      cancelledSales: 0,
      cancelledOrdersCount: 0,
    });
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

function synthesizeEmptySeries(from: Date, to: Date): DailyPoint[] {
  return eachDayKeyInRange(from, to).map((key) => ({
    date: key,
    grossSales: 0,
    unitsSold: 0,
    ordersCount: 0,
    visits: 0,
    cancelledSales: 0,
    cancelledOrdersCount: 0,
  }));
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

  const series = await loadSeries({
    userId: session.user.id,
    from,
    to,
    sku: parsed.data.sku?.trim() || undefined,
    accountId: parsed.data.accountId,
  });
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
    compareSeries = await loadSeries({
      userId: session.user.id,
      from: cFrom,
      to: cTo,
      sku: parsed.data.sku?.trim() || undefined,
      accountId: parsed.data.accountId,
    });
    compareTotals = totalsFromSeries(compareSeries);
  }

  return Response.json({
    series: series.map(pointWithDerived),
    totals,
    compareSeries: compareSeries?.map(pointWithDerived) ?? null,
    compareTotals,
  });
}
