import { z } from "zod";

import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { isSellerRestricted, requireSessionWith, sellerScopeCampaignIds } from "@/lib/account-scope";
import { MARKETPLACE_PROVIDERS } from "@/lib/integrations";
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
  campaignId: z.string().optional(),
  sellerId: z.string().optional(),
  compareFrom: z.string().optional(),
  compareTo: z.string().optional(),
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

type AccountMeta = { id: string; label: string; provider: string };

type ItemRow = {
  externalItemId: string;
  accountId: string;
  accountLabel: string;
  provider: string;
  title: string;
  thumbnail: string | null;
  permalink: string | null;
  status: string | null;
  grossSales: number;
  ordersCount: number;
  unitsSold: number;
  visits: number;
  cancelledSales: number;
  cancelledOrdersCount: number;
  skus: string[];
};

function emptyTotals(): ItemTotals {
  return { grossSales: 0, unitsSold: 0, ordersCount: 0, visits: 0 };
}

async function aggregateItems(opts: {
  accountIds: string[];
  accountById: Map<string, AccountMeta>;
  from: Date;
  to: Date;
  allowedItemIds: Set<string> | null;
}): Promise<{ items: Omit<ItemRow, "skus">[]; totals: ItemTotals }> {
  const { accountIds, accountById, from, to, allowedItemIds } = opts;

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
    return { items: [], totals: emptyTotals() };
  }

  const aggValues = Array.from(aggMap.values());
  // 2 INs em vez de OR explosivo: para N contas × M items, OR gera N×M
  // condições — com 10 contas e ~5k items isso vira ~50k checks lineares no
  // SQLite (lento + risco de estourar SQLITE_LIMIT_VARIABLE_NUMBER). Os 2 INs
  // usam o índice composto e podem trazer pares não-presentes em aggMap, mas
  // o lookup por chave depois descarta os extras sem custo.
  const distinctExternalItemIds = Array.from(
    new Set(aggValues.map((a) => a.externalItemId)),
  );
  const mlItems = await prisma.mlItem.findMany({
    where: {
      accountId: { in: accountIds },
      externalItemId: { in: distinctExternalItemIds },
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

  return { items, totals };
}

export async function GET(request: Request) {
  try {
    return await handleGet(request);
  } catch (err) {
    // Sem o catch, throws viram 500 sem corpo útil — o client vê só "Erro ao
    // carregar anúncios" sem nenhum sinal do que quebrou. Logamos a stack no
    // servidor e devolvemos a mensagem pro client poder mostrar.
    const message = err instanceof Error ? err.message : "Erro inesperado";
    console.error("[api/metrics/items] erro:", err);
    return Response.json({ error: message }, { status: 500 });
  }
}

async function handleGet(request: Request) {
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

  let compareFrom: Date | null = null;
  let compareTo: Date | null = null;
  if (parsed.data.compareFrom && parsed.data.compareTo) {
    try {
      compareFrom = parseDateKey(parsed.data.compareFrom, "start");
      compareTo = parseDateKey(parsed.data.compareTo, "end");
    } catch {
      return Response.json({ error: "Datas inválidas" }, { status: 400 });
    }
  }

  const parseCsv = (v: string | undefined) => {
    if (!v) return undefined;
    const parts = v.split(",").map((s) => s.trim()).filter(Boolean);
    return parts.length > 0 ? parts : undefined;
  };
  const accountIdsCsv = parseCsv(parsed.data.accountId);
  let sellerIdsCsv = parseCsv(parsed.data.sellerId);
  const campaignIdsCsv = parseCsv(parsed.data.campaignId);

  // Restrição "restrito_ao_proprio_vendedor": força filtro pelo linkedSeller.
  if (isSellerRestricted(guard.user)) {
    if (!guard.user.linkedSellerId) {
      return Response.json({
        items: [],
        totals: emptyTotals(),
        compareItems: null,
        compareTotals: null,
      });
    }
    sellerIdsCsv = [guard.user.linkedSellerId];
  }

  const accountFilter: {
    accountId: string;
    provider: { in: string[] };
    id?: { in: string[] };
    responsibleSellerId?: { in: string[] };
  } = {
    accountId: guard.accountId,
    // ERPs (Tiny) não geram pedidos — fora da agregação de métricas.
    provider: { in: Array.from(MARKETPLACE_PROVIDERS) },
  };
  if (accountIdsCsv) accountFilter.id = { in: accountIdsCsv };
  if (sellerIdsCsv) accountFilter.responsibleSellerId = { in: sellerIdsCsv };
  const accounts = await prisma.integrationAccount.findMany({
    where: accountFilter,
    select: { id: true, label: true, provider: true },
  });
  if (accounts.length === 0) {
    return Response.json({
      items: [],
      totals: emptyTotals(),
      compareItems: null,
      compareTotals: null,
    });
  }
  const accountIds = accounts.map((a) => a.id);
  const accountById = new Map(accounts.map((a) => [a.id, a]));

  const sku = parsed.data.sku?.trim() || undefined;

  // Lista de SKUs efetiva: união dos SKUs de TODAS as campanhas selecionadas.
  // Interseção com sku= quando ambos vêm. allowedItemIds é derivado de
  // OrderItem dentro da janela principal. Aplica restrição de seller também.
  let skuFilter: string[] | null = null;
  const allowedCampaignIds = await sellerScopeCampaignIds(guard.user, prisma);
  let effectiveCampaignIds = campaignIdsCsv;
  if (allowedCampaignIds !== null) {
    if (effectiveCampaignIds) {
      effectiveCampaignIds = effectiveCampaignIds.filter((id) =>
        allowedCampaignIds.includes(id),
      );
      if (effectiveCampaignIds.length === 0) {
        return Response.json({
          items: [],
          totals: emptyTotals(),
          compareItems: null,
          compareTotals: null,
        });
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

  let allowedItemIds: Set<string> | null = null;
  if (skuFilter) {
    if (skuFilter.length === 0) {
      return Response.json({
        items: [],
        totals: emptyTotals(),
        compareItems: null,
        compareTotals: null,
      });
    }
    const items = await prisma.orderItem.findMany({
      where: {
        sku: { in: skuFilter },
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
      return Response.json({
        items: [],
        totals: emptyTotals(),
        compareItems: null,
        compareTotals: null,
      });
    }
  }

  const main = await aggregateItems({
    accountIds,
    accountById,
    from,
    to,
    allowedItemIds,
  });

  const compare =
    compareFrom && compareTo
      ? await aggregateItems({
          accountIds,
          accountById,
          from: compareFrom,
          to: compareTo,
          allowedItemIds,
        })
      : null;

  // SKUs registrados em OrderItem para cada externalItemId da janela principal.
  // Cruzar com sistemas internos — usuário pediu o SKU abaixo do título.
  const externalItemIds = main.items.map((i) => i.externalItemId);
  const skuRows =
    externalItemIds.length === 0
      ? []
      : await prisma.orderItem.findMany({
          where: {
            sku: { not: null },
            externalItemId: { in: externalItemIds },
            order: {
              accountId: { in: accountIds },
              paidAt: { gte: from, lte: to },
            },
          },
          select: {
            externalItemId: true,
            sku: true,
            order: { select: { accountId: true } },
          },
          distinct: ["externalItemId", "sku"],
        });
  const skusByKey = new Map<string, string[]>();
  for (const r of skuRows) {
    if (!r.sku) continue;
    const key = `${r.order.accountId}:${r.externalItemId}`;
    const list = skusByKey.get(key) ?? [];
    if (!list.includes(r.sku)) list.push(r.sku);
    skusByKey.set(key, list);
  }

  const items: ItemRow[] = main.items.map((i) => ({
    ...i,
    skus: skusByKey.get(`${i.accountId}:${i.externalItemId}`) ?? [],
  }));

  return Response.json({
    items,
    totals: main.totals,
    compareItems: compare?.items ?? null,
    compareTotals: compare?.totals ?? null,
  });
}
