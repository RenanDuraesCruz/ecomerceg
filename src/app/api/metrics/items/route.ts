import { z } from "zod";

import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import {
  endOfLocalDayFromKey,
  startOfLocalDayFromKey,
  toDateKey,
} from "@/lib/tz";

const querySchema = z.object({
  from: z.string(),
  to: z.string(),
  sku: z.string().optional(),
  accountId: z.string().optional(),
});

const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

function parseDateKey(value: string, kind: "start" | "end"): Date {
  if (!DATE_KEY_RE.test(value)) {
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

type ItemTotals = {
  grossSales: number;
  unitsSold: number;
  ordersCount: number;
  visits: number;
};

function emptyTotals(): ItemTotals {
  return { grossSales: 0, unitsSold: 0, ordersCount: 0, visits: 0 };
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

  const accountFilter: { userId: string; id?: string } = {
    userId: session.user.id,
  };
  if (parsed.data.accountId) accountFilter.id = parsed.data.accountId;
  const accounts = await prisma.integrationAccount.findMany({
    where: accountFilter,
    select: { id: true, label: true, provider: true },
  });
  if (accounts.length === 0) {
    return Response.json({ items: [], totals: emptyTotals() });
  }
  const accountIds = accounts.map((a) => a.id);
  const accountById = new Map(accounts.map((a) => [a.id, a]));

  const sku = parsed.data.sku?.trim() || undefined;

  // SKU é gravado em OrderItem, não em DailyItemMetric ou MlItem. Pra filtrar
  // a lista, derivamos os externalItemIds que tiveram OrderItem com esse SKU
  // dentro da janela.
  let allowedItemIds: Set<string> | null = null;
  if (sku) {
    const items = await prisma.orderItem.findMany({
      where: {
        sku,
        order: {
          accountId: { in: accountIds },
          paidAt: { gte: from, lte: to },
        },
      },
      select: { externalItemId: true },
      distinct: ["externalItemId"],
    });
    allowedItemIds = new Set(items.map((i) => i.externalItemId));
    if (allowedItemIds.size === 0) {
      return Response.json({ items: [], totals: emptyTotals() });
    }
  }

  const rows = await prisma.dailyItemMetric.findMany({
    where: {
      accountId: { in: accountIds },
      date: { gte: from, lte: to },
      ...(allowedItemIds
        ? { externalItemId: { in: Array.from(allowedItemIds) } }
        : {}),
    },
  });

  type Agg = {
    accountId: string;
    externalItemId: string;
    grossSales: number;
    unitsSold: number;
    ordersCount: number;
    visits: number;
    cancelledSales: number;
    cancelledOrdersCount: number;
  };
  const aggMap = new Map<string, Agg>();
  for (const r of rows) {
    const key = `${r.accountId}:${r.externalItemId}`;
    let agg = aggMap.get(key);
    if (!agg) {
      agg = {
        accountId: r.accountId,
        externalItemId: r.externalItemId,
        grossSales: 0,
        unitsSold: 0,
        ordersCount: 0,
        visits: 0,
        cancelledSales: 0,
        cancelledOrdersCount: 0,
      };
      aggMap.set(key, agg);
    }
    agg.grossSales += r.grossSales;
    agg.unitsSold += r.unitsSold;
    agg.ordersCount += r.ordersCount;
    agg.visits += r.visits;
    agg.cancelledSales += r.cancelledSales;
    agg.cancelledOrdersCount += r.cancelledOrdersCount;
  }

  if (aggMap.size === 0) {
    return Response.json({ items: [], totals: emptyTotals() });
  }

  const aggValues = Array.from(aggMap.values());
  const mlItems = await prisma.mlItem.findMany({
    where: {
      OR: aggValues.map((a) => ({
        accountId: a.accountId,
        externalItemId: a.externalItemId,
      })),
    },
  });
  const metadataByKey = new Map(
    mlItems.map((i) => [`${i.accountId}:${i.externalItemId}`, i]),
  );

  const items = aggValues
    .map((a) => {
      const meta = metadataByKey.get(`${a.accountId}:${a.externalItemId}`);
      const acc = accountById.get(a.accountId);
      return {
        externalItemId: a.externalItemId,
        accountId: a.accountId,
        accountLabel: acc?.label ?? "",
        provider: acc?.provider ?? "",
        title: meta?.title ?? a.externalItemId,
        thumbnail: meta?.thumbnail ?? null,
        permalink: meta?.permalink ?? null,
        status: meta?.status ?? null,
        grossSales: a.grossSales,
        ordersCount: a.ordersCount,
        unitsSold: a.unitsSold,
        visits: a.visits,
        cancelledSales: a.cancelledSales,
        cancelledOrdersCount: a.cancelledOrdersCount,
      };
    })
    .sort((a, b) => b.grossSales - a.grossSales);

  const totals = items.reduce<ItemTotals>(
    (acc, it) => ({
      grossSales: acc.grossSales + it.grossSales,
      unitsSold: acc.unitsSold + it.unitsSold,
      ordersCount: acc.ordersCount + it.ordersCount,
      visits: acc.visits + it.visits,
    }),
    emptyTotals(),
  );

  return Response.json({ items, totals });
}
