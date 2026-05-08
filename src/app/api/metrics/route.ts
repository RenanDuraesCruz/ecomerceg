import { z } from "zod";
import { startOfDay, endOfDay, eachDayOfInterval, formatISO } from "date-fns";

import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import {
  pointWithDerived,
  totalsFromSeries,
  type DailyPoint,
} from "@/lib/metrics";

const querySchema = z.object({
  from: z.string(),
  to: z.string(),
  sku: z.string().optional(),
  compareFrom: z.string().optional(),
  compareTo: z.string().optional(),
  accountId: z.string().optional(),
});

function parseDate(value: string) {
  // Accept yyyy-mm-dd or full ISO. Anchor at UTC midnight.
  const d = new Date(value.length === 10 ? `${value}T00:00:00.000Z` : value);
  if (Number.isNaN(d.getTime())) throw new Error(`Invalid date: ${value}`);
  return d;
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
      date: { gte: startOfDay(opts.from), lte: endOfDay(opts.to) },
      ...(opts.sku ? { sku: opts.sku } : { sku: null }),
    },
    orderBy: { date: "asc" },
  });

  // Aggregate across accounts per day.
  const byDay = new Map<string, DailyPoint>();
  for (const day of eachDayOfInterval({ start: opts.from, end: opts.to })) {
    const key = formatISO(day, { representation: "date" });
    byDay.set(key, {
      date: key,
      grossSales: 0,
      unitsSold: 0,
      ordersCount: 0,
      visits: 0,
    });
  }

  for (const row of rows) {
    const key = formatISO(row.date, { representation: "date" });
    const point = byDay.get(key);
    if (!point) continue;
    point.grossSales += row.grossSales;
    point.unitsSold += row.unitsSold;
    point.ordersCount += row.ordersCount;
    point.visits += row.visits;
  }

  return Array.from(byDay.values());
}

function synthesizeEmptySeries(from: Date, to: Date): DailyPoint[] {
  return eachDayOfInterval({ start: from, end: to }).map((day) => ({
    date: formatISO(day, { representation: "date" }),
    grossSales: 0,
    unitsSold: 0,
    ordersCount: 0,
    visits: 0,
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

  const from = parseDate(parsed.data.from);
  const to = parseDate(parsed.data.to);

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
    compareSeries = await loadSeries({
      userId: session.user.id,
      from: parseDate(parsed.data.compareFrom),
      to: parseDate(parsed.data.compareTo),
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
