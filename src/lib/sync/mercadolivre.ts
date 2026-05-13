import pLimit from "p-limit";

import { prisma } from "@/lib/prisma";
import { mlFetch } from "@/lib/ml-fetch";
import { defaultBackfillRange } from "@/lib/sync-window";
import {
  daysBetweenKeys,
  eachDayKeyInRange,
  endOfLocalDayFromKey,
  shiftDaysKey,
  startOfLocalDayFromKey,
  toDateKey,
} from "@/lib/tz";

const ORDERS_PAGE_SIZE = 50;
const ORDERS_MAX_OFFSET = 1000; // ML hard limit per query window
const ITEMS_PAGE_SIZE = 100; // ML aceita até 100 em /users/.../items/search
const ITEMS_MULTIGET_CHUNK = 20; // ML aceita até 20 em /items?ids=...
const VISITS_CONCURRENCY = 5;

// Overlap aplicado em `sinceUpdatedAt` no incremental — orders cuja
// `last_updated` caia antes do `lastSyncAt` da run anterior podem ter
// chegado em flight ou tido updates atrasados; pegamos com folga.
// 24h cobre o caso de ML atualizar uma order várias horas depois do paidAt
// (descoberto em 13/05/2026: 25 orders de dia 12 só viraram visíveis no
// incremental após gap >1h, drift de R$ 1585 vs painel ML até o backfill).
const INCREMENTAL_OVERLAP_MS = 24 * 60 * 60 * 1000;

// Janela rolling: dados mais antigos que isso são podados a cada sync.
// Mantém SQLite enxuto e respeita ~6 meses de histórico que o painel
// do ML também expõe. V2: cron dedicado em vez de inline no sync.
const RETENTION_DAYS = 180;

// ---------- ML response shapes (only the fields we care about) ----------

type MlOrder = {
  id: number;
  status: string;
  total_amount: number;
  currency_id?: string;
  date_created: string;
  date_closed?: string | null;
  buyer?: { nickname?: string | null } | null;
  order_items: Array<{
    item: {
      id: string;
      title: string;
      seller_sku?: string | null;
      variation_id?: number | string | null;
    };
    quantity: number;
    unit_price: number;
  }>;
};

type MlOrdersPage = {
  results: MlOrder[];
  paging: { total: number; offset: number; limit: number };
};

type MlItemsSearchPage = {
  results: string[]; // item IDs (MLBxxxx)
  paging: { total: number; offset: number; limit: number };
};

type MlVisitsResponse = {
  total_visits: number;
  results: Array<{ date: string; total: number }>;
};

type MlItemMultigetEntry = {
  code: number;
  body: {
    id?: string;
    title?: string;
    thumbnail?: string | null;
    permalink?: string | null;
    status?: string | null;
    error?: string;
  };
};

type ItemMetadata = {
  title: string;
  thumbnail: string | null;
  permalink: string | null;
  status: string | null;
};

// ---------- public API ----------

export type SyncMode = "backfill" | "incremental";

export type SyncOptions =
  | { mode: "backfill" }
  | { mode: "incremental"; sinceUpdatedAt: Date };

export type SyncResult = {
  ordersSynced: number;
  uniqueItems: number;
  daysAggregated: number;
  fromDate: string;
  toDate: string;
  mode: SyncMode;
  /** True quando atingimos o cap de 1000 orders sem conseguir mais split
   * (janela de 1 dia com >1000 vendas no backfill, ou >1000 updates desde
   * o último sync no incremental). */
  hitOrdersCap: boolean;
};

export async function syncAccount(
  accountId: string,
  opts: SyncOptions,
): Promise<SyncResult> {
  const account = await prisma.integrationAccount.findUnique({
    where: { id: accountId },
  });
  if (!account) throw new Error("Conta não encontrada.");
  if (account.provider !== "MERCADO_LIVRE") {
    throw new Error("syncAccount só suporta MERCADO_LIVRE.");
  }
  if (account.status !== "CONNECTED" || !account.externalAccountId) {
    throw new Error("Conta não está conectada. Refaça o OAuth.");
  }

  // Janela visível em qualquer modo: rolling 4 meses até ontem. Usada pra
  // delimitar o set de items pra visits e o escopo de rebuild no backfill.
  const window = defaultBackfillRange(new Date());

  try {
    await pruneOldData(account.id);

    let orders: MlOrder[];
    let hitCap = false;

    if (opts.mode === "backfill") {
      const res = await fetchOrdersBackfill({
        account,
        sellerId: account.externalAccountId,
        from: window.from,
        to: window.to,
      });
      orders = res.orders;
      hitCap = res.hitCap;
    } else {
      const since = new Date(opts.sinceUpdatedAt.getTime() - INCREMENTAL_OVERLAP_MS);
      const res = await fetchOrdersIncremental({
        account,
        sellerId: account.externalAccountId,
        sinceUpdatedAt: since,
      });
      orders = res.orders;
      hitCap = res.hitCap;
    }

    const upsertResult = await upsertOrders(account.id, orders);

    // Denominador de visits/conversion = items ativos hoje ∪ items que
    // venderam no período (pra cobrir os que foram pausados depois da venda).
    // Derivamos do DB (não só do array `orders`) porque o incremental tem
    // delta pequeno mas precisa varrer items da janela toda pro rebuild.
    const dbItemRows = await prisma.orderItem.findMany({
      where: {
        order: {
          accountId: account.id,
          paidAt: { gte: window.from, lte: window.to },
        },
      },
      select: { externalItemId: true, title: true },
    });
    const orderedItemIds = new Set<string>();
    const fallbackTitles = new Map<string, string>();
    for (const row of dbItemRows) {
      orderedItemIds.add(row.externalItemId);
      fallbackTitles.set(row.externalItemId, row.title);
    }
    const sellerItemIds = await fetchSellerItemIds({
      account,
      sellerId: account.externalAccountId,
    });
    const itemIds = new Set<string>([...orderedItemIds, ...sellerItemIds]);
    const itemIdList = Array.from(itemIds);

    const metadata = await fetchItemMetadata({
      account,
      itemIds: itemIdList,
    });
    await upsertMlItems(account.id, itemIdList, metadata, fallbackTitles);

    // Visits cobrem a janela inteira independente do modo: `time_window`
    // retorna N dias em 1 chamada por item, então não custa nada extra
    // pegar 120 dias em vez de 30. Garante que rebuildMetricsPartial tem
    // visits pra qualquer touched day antigo.
    const visitsByItemAndDay = await fetchVisitsByDay({
      account,
      itemIds: itemIdList,
      from: window.from,
      to: window.to,
    });

    let daysAggregated: number;
    if (opts.mode === "backfill") {
      daysAggregated = await rebuildMetrics({
        accountId: account.id,
        from: window.from,
        to: window.to,
        visitsByItemAndDay,
      });
    } else {
      daysAggregated = await rebuildMetricsPartial({
        accountId: account.id,
        touchedDays: upsertResult.touchedDays,
        visitsByItemAndDay,
      });
    }

    await prisma.integrationAccount.update({
      where: { id: account.id },
      data: { lastSyncAt: new Date(), lastSyncError: null },
    });

    return {
      ordersSynced: orders.length,
      uniqueItems: itemIds.size,
      daysAggregated,
      fromDate: toDateKey(window.from),
      toDate: toDateKey(window.to),
      mode: opts.mode,
      hitOrdersCap: hitCap,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erro desconhecido";
    await prisma.integrationAccount.update({
      where: { id: account.id },
      data: { lastSyncError: message },
    });
    throw err;
  }
}

// ---------- helpers ----------

// Apaga Order + DailyMetric + DailyItemMetric anteriores ao cutoff. OrderItem
// cai por cascade (onDelete: Cascade no schema). MlItem é metadata, não tem
// data — fica intacto. Idempotente; não toca em rows fora do accountId.
async function pruneOldData(accountId: string): Promise<void> {
  const cutoffKey = shiftDaysKey(toDateKey(new Date()), -RETENTION_DAYS);
  const cutoff = startOfLocalDayFromKey(cutoffKey);
  await prisma.order.deleteMany({
    where: { accountId, paidAt: { lt: cutoff } },
  });
  await prisma.dailyMetric.deleteMany({
    where: { accountId, date: { lt: cutoff } },
  });
  await prisma.dailyItemMetric.deleteMany({
    where: { accountId, date: { lt: cutoff } },
  });
}

// Pagina UMA sub-janela com cap de 1000 (ML hard limit). Retorna orders
// fetched + paging.total reportado pelo ML. Caller decide se split.
async function fetchOrdersChunk(args: {
  account: Parameters<typeof mlFetch>[0];
  sellerId: string;
  from: Date;
  to: Date;
}): Promise<{ orders: MlOrder[]; total: number }> {
  const all: MlOrder[] = [];
  let offset = 0;
  let total = 0;
  while (true) {
    const params = new URLSearchParams({
      seller: args.sellerId,
      "order.date_created.from": args.from.toISOString(),
      "order.date_created.to": args.to.toISOString(),
      sort: "date_desc",
      offset: String(offset),
      limit: String(ORDERS_PAGE_SIZE),
    });
    const page = await mlFetch<MlOrdersPage>(
      args.account,
      `/orders/search?${params.toString()}`,
    );
    all.push(...page.results);
    total = page.paging.total;
    offset += ORDERS_PAGE_SIZE;
    if (offset >= page.paging.total) break;
    if (offset >= ORDERS_MAX_OFFSET) break;
  }
  return { orders: all, total };
}

// Binary subdivide quando paging.total > 1000. Cobre o caso "10k orders na
// janela de 4 meses" — recursão divide até cada sub-janela caber em ≤ 1000.
// Sequencial (não Promise.all) pra não estourar rate limit em árvore larga;
// mlFetch já trata 429 com Retry-After, mas controlar o paralelismo dá um
// padrão de pressão mais previsível.
async function fetchOrdersBackfill(args: {
  account: Parameters<typeof mlFetch>[0];
  sellerId: string;
  from: Date;
  to: Date;
}): Promise<{ orders: MlOrder[]; hitCap: boolean }> {
  const chunk = await fetchOrdersChunk(args);
  if (chunk.total <= ORDERS_MAX_OFFSET) {
    return { orders: chunk.orders, hitCap: false };
  }
  // Total estourou o cap → split. Descarta `chunk.orders` (vamos refazer
  // as duas metades — mais simples que merge + dedupe).
  const fromKey = toDateKey(args.from);
  const toKey = toDateKey(args.to);
  const dayDiff = daysBetweenKeys(fromKey, toKey);
  if (dayDiff < 1) {
    // Janela de 1 dia com >1000 vendas — patológico. Flag e usa o que veio.
    return { orders: chunk.orders, hitCap: true };
  }
  const splitDays = Math.floor((dayDiff + 1) / 2);
  const midKey = shiftDaysKey(fromKey, splitDays);
  const leftTo = endOfLocalDayFromKey(shiftDaysKey(midKey, -1));
  const rightFrom = startOfLocalDayFromKey(midKey);

  const left = await fetchOrdersBackfill({
    ...args,
    from: args.from,
    to: leftTo,
  });
  const right = await fetchOrdersBackfill({
    ...args,
    from: rightFrom,
    to: args.to,
  });
  return {
    orders: [...left.orders, ...right.orders],
    hitCap: left.hitCap || right.hitCap,
  };
}

// Delta sync: orders cuja last_updated >= sinceUpdatedAt. Pega tanto vendas
// novas (acabaram de chegar) quanto vendas existentes que mudaram de status
// (pagamento confirmado, cancelamento, envio etc.). Cap de 1000 raramente
// é atingido em 1 dia; se atingir, flag pro toast — usuário roda backfill
// manual pra cobrir.
async function fetchOrdersIncremental(args: {
  account: Parameters<typeof mlFetch>[0];
  sellerId: string;
  sinceUpdatedAt: Date;
}): Promise<{ orders: MlOrder[]; hitCap: boolean }> {
  const all: MlOrder[] = [];
  let offset = 0;
  let hitCap = false;
  while (true) {
    const params = new URLSearchParams({
      seller: args.sellerId,
      "order.date_last_updated.from": args.sinceUpdatedAt.toISOString(),
      sort: "date_desc",
      offset: String(offset),
      limit: String(ORDERS_PAGE_SIZE),
    });
    const page = await mlFetch<MlOrdersPage>(
      args.account,
      `/orders/search?${params.toString()}`,
    );
    all.push(...page.results);
    offset += ORDERS_PAGE_SIZE;
    if (offset >= page.paging.total) break;
    if (offset >= ORDERS_MAX_OFFSET) {
      hitCap = page.paging.total > ORDERS_MAX_OFFSET;
      break;
    }
  }
  return { orders: all, hitCap };
}

// Lista todos os items do seller (MLB...), de qualquer status (active, paused,
// under_review, closed). Sem filtro porque items pausados/fechados também
// recebem visitas no painel ML enquanto estiveram visíveis no período — se
// não inclui-los aqui, o denominador de visits/conversion fica baixo (caso
// real: 115 visitas perdidas em 12 dias por filtrar status=active).
// Quantidade é bounded em centenas pra um seller típico; cada chamada retorna
// só IDs (payload pequeno).
async function fetchSellerItemIds(args: {
  account: Parameters<typeof mlFetch>[0];
  sellerId: string;
}): Promise<string[]> {
  const all: string[] = [];
  let offset = 0;
  while (true) {
    const params = new URLSearchParams({
      offset: String(offset),
      limit: String(ITEMS_PAGE_SIZE),
    });
    const page = await mlFetch<MlItemsSearchPage>(
      args.account,
      `/users/${encodeURIComponent(args.sellerId)}/items/search?${params.toString()}`,
    );
    all.push(...page.results);
    offset += ITEMS_PAGE_SIZE;
    if (offset >= page.paging.total) break;
  }
  return all;
}

// Multiget de metadata via /items?ids=A,B,...&attributes=... (até 20/req).
// Usado pra popular MlItem com thumbnail/permalink/título atual. Items que
// retornarem código != 200 (privados, removidos, etc.) ficam ausentes do
// Map; o caller usa fallbackTitles do OrderItem.
async function fetchItemMetadata(args: {
  account: Parameters<typeof mlFetch>[0];
  itemIds: string[];
}): Promise<Map<string, ItemMetadata>> {
  const result = new Map<string, ItemMetadata>();
  for (let i = 0; i < args.itemIds.length; i += ITEMS_MULTIGET_CHUNK) {
    const chunk = args.itemIds.slice(i, i + ITEMS_MULTIGET_CHUNK);
    const params = new URLSearchParams({
      ids: chunk.join(","),
      attributes: "id,title,thumbnail,permalink,status",
    });
    try {
      const res = await mlFetch<MlItemMultigetEntry[]>(
        args.account,
        `/items?${params.toString()}`,
      );
      for (const entry of res) {
        if (entry.code !== 200) continue;
        const id = entry.body?.id;
        const title = entry.body?.title;
        if (!id || !title) continue;
        result.set(id, {
          title,
          thumbnail: entry.body?.thumbnail ?? null,
          permalink: entry.body?.permalink ?? null,
          status: entry.body?.status ?? null,
        });
      }
    } catch {
      // Chunk inteiro falhou — segue, missing items vão usar fallback.
    }
  }
  return result;
}

async function upsertMlItems(
  accountId: string,
  itemIds: string[],
  metadata: Map<string, ItemMetadata>,
  fallbackTitles: Map<string, string>,
): Promise<void> {
  for (const itemId of itemIds) {
    const meta = metadata.get(itemId);
    const title = meta?.title ?? fallbackTitles.get(itemId) ?? itemId;
    const data = {
      accountId,
      externalItemId: itemId,
      title,
      thumbnail: meta?.thumbnail ?? null,
      permalink: meta?.permalink ?? null,
      status: meta?.status ?? null,
    };
    await prisma.mlItem.upsert({
      where: {
        accountId_externalItemId: { accountId, externalItemId: itemId },
      },
      update: data,
      create: data,
    });
  }
}

// Upserta orders e retorna touchedDays — o set de dayKeys em APP_TZ que esses
// orders ocupam (antes da mudança + depois). Pra incremental, isso vira o
// escopo de `rebuildMetricsPartial`. Pra backfill o caller ignora.
async function upsertOrders(
  accountId: string,
  orders: MlOrder[],
): Promise<{ touchedDays: Set<string> }> {
  const touchedDays = new Set<string>();

  // Captura paidAt antigo dos orders que vamos upsertar (pra cobrir o caso
  // de paidAt mudar entre status — ex.: paid → cancelled em outro dia).
  const externalOrderIds = orders.map((o) => String(o.id));
  if (externalOrderIds.length > 0) {
    const existing = await prisma.order.findMany({
      where: {
        accountId,
        externalOrderId: { in: externalOrderIds },
      },
      select: { paidAt: true },
    });
    for (const e of existing) {
      if (e.paidAt) touchedDays.add(toDateKey(e.paidAt));
    }
  }

  for (const order of orders) {
    const data = {
      accountId,
      externalOrderId: String(order.id),
      status: order.status,
      totalAmount: order.total_amount,
      currency: order.currency_id ?? "BRL",
      buyerNickname: order.buyer?.nickname ?? null,
      // ML deixa date_closed=null pra orders pagos mas ainda não fechados
      // (paid → in_transit → delivered → date_closed). Usar date_created como
      // anchor pra agregação garante que esses orders entram no DailyMetric.
      paidAt: new Date(order.date_closed ?? order.date_created),
      createdAtRemote: new Date(order.date_created),
      rawJson: JSON.stringify(order),
    };

    touchedDays.add(toDateKey(data.paidAt));

    const upserted = await prisma.order.upsert({
      where: {
        accountId_externalOrderId: {
          accountId,
          externalOrderId: data.externalOrderId,
        },
      },
      update: data,
      create: data,
      select: { id: true },
    });

    // Reset items so renames/quantity changes from ML are reflected.
    await prisma.orderItem.deleteMany({ where: { orderId: upserted.id } });
    if (order.order_items.length > 0) {
      await prisma.orderItem.createMany({
        data: order.order_items.map((item) => ({
          orderId: upserted.id,
          externalItemId: item.item.id,
          sku: item.item.seller_sku ?? null,
          title: item.item.title,
          quantity: item.quantity,
          unitPrice: item.unit_price,
          variationId:
            item.item.variation_id != null ? String(item.item.variation_id) : null,
        })),
      });
    }
  }

  return { touchedDays };
}

// Visitas per-item por dia. Loop com p-limit(5) — sem isso, com ~500 items
// ativos × 10 contas o cron diário levaria ~50min só de visits. Concurrency=5
// cabe folgada no rate limit do app ML (mlFetch já trata 429 com retry).
async function fetchVisitsByDay(args: {
  account: Parameters<typeof mlFetch>[0];
  itemIds: string[];
  from: Date;
  to: Date;
}): Promise<Map<string, Map<string, number>>> {
  const days = Math.max(
    1,
    Math.ceil((args.to.getTime() - args.from.getTime()) / 86_400_000) + 1,
  );
  const ending = toDateKey(args.to);

  const limit = pLimit(VISITS_CONCURRENCY);
  const perItem = new Map<string, Map<string, number>>();
  await Promise.all(
    args.itemIds.map((itemId) =>
      limit(async () => {
        try {
          const res = await mlFetch<MlVisitsResponse>(
            args.account,
            `/items/${encodeURIComponent(itemId)}/visits/time_window?last=${days}&unit=day&ending=${ending}`,
          );
          const itemMap = new Map<string, number>();
          for (const point of res.results ?? []) {
            const day = point.date.slice(0, 10); // YYYY-MM-DD
            itemMap.set(day, (itemMap.get(day) ?? 0) + (point.total ?? 0));
          }
          perItem.set(itemId, itemMap);
        } catch {
          // Item privado / removido → ignora; sync segue.
        }
      }),
    ),
  );
  return perItem;
}

// Statuses que o painel ML conta como "venda" no bruto. paid + cancelled +
// partially_refunded — esse último é venda real (cliente recebeu, manteve, ML
// reembolsou parcial; transação não foi desfeita). Cancelled também alimenta
// cancelled* (subconjunto do bruto). partially_refunded entra no bruto mas
// NÃO em cancelled. Outras statuses (confirmed, payment_required, invalid)
// ficam salvas no Order mas não somam em métricas.
const SALE_STATUSES = new Set(["paid", "cancelled", "partially_refunded"]);

type AccountBucket = {
  date: Date;
  grossSales: number;
  unitsSold: number;
  ordersCount: number;
  cancelledSales: number;
  cancelledUnits: number;
  cancelledOrdersCount: number;
  partiallyRefundedSales: number;
  partiallyRefundedUnits: number;
  partiallyRefundedOrdersCount: number;
};

type ItemBucket = AccountBucket;

function emptyAccountBucket(dayKey: string): AccountBucket {
  return {
    date: startOfLocalDayFromKey(dayKey),
    grossSales: 0,
    unitsSold: 0,
    ordersCount: 0,
    cancelledSales: 0,
    cancelledUnits: 0,
    cancelledOrdersCount: 0,
    partiallyRefundedSales: 0,
    partiallyRefundedUnits: 0,
    partiallyRefundedOrdersCount: 0,
  };
}

// Aplica orders em buckets per-day. Account-level usa Order.totalAmount
// (com frete, igual painel ML). Per-item usa unitPrice×quantity sem frete —
// não dá pra splitar frete entre items do mesmo pedido. Soma da coluna
// "Vendas Brutas" da tabela pode ficar um pouco abaixo do card.
function applyOrdersToBuckets(
  orders: Array<{
    paidAt: Date | null;
    status: string;
    totalAmount: number;
    items: Array<{ externalItemId: string; quantity: number; unitPrice: number }>;
  }>,
  accountBuckets: Map<string, AccountBucket>,
  itemBuckets: Map<string, Map<string, ItemBucket>>,
  acceptDay: (key: string) => boolean,
): void {
  for (const order of orders) {
    if (!order.paidAt) continue;
    if (!SALE_STATUSES.has(order.status)) continue;
    const dayKey = toDateKey(order.paidAt);
    if (!acceptDay(dayKey)) continue;
    const accountBucket = accountBuckets.get(dayKey);
    if (!accountBucket) continue;

    const isCancelled = order.status === "cancelled";
    const isPartiallyRefunded = order.status === "partially_refunded";
    const totalUnits = order.items.reduce((s, i) => s + i.quantity, 0);
    accountBucket.grossSales += order.totalAmount;
    accountBucket.ordersCount += 1;
    accountBucket.unitsSold += totalUnits;
    if (isCancelled) {
      accountBucket.cancelledSales += order.totalAmount;
      accountBucket.cancelledOrdersCount += 1;
      accountBucket.cancelledUnits += totalUnits;
    }
    if (isPartiallyRefunded) {
      accountBucket.partiallyRefundedSales += order.totalAmount;
      accountBucket.partiallyRefundedOrdersCount += 1;
      accountBucket.partiallyRefundedUnits += totalUnits;
    }

    const perItemAggInOrder = new Map<string, { units: number; sales: number }>();
    for (const item of order.items) {
      const cur = perItemAggInOrder.get(item.externalItemId) ?? {
        units: 0,
        sales: 0,
      };
      cur.units += item.quantity;
      cur.sales += item.unitPrice * item.quantity;
      perItemAggInOrder.set(item.externalItemId, cur);
    }
    for (const [itemId, agg] of perItemAggInOrder) {
      let dayMap = itemBuckets.get(itemId);
      if (!dayMap) {
        dayMap = new Map();
        itemBuckets.set(itemId, dayMap);
      }
      let bucket = dayMap.get(dayKey);
      if (!bucket) {
        bucket = emptyAccountBucket(dayKey);
        dayMap.set(dayKey, bucket);
      }
      bucket.grossSales += agg.sales;
      bucket.unitsSold += agg.units;
      bucket.ordersCount += 1;
      if (isCancelled) {
        bucket.cancelledSales += agg.sales;
        bucket.cancelledUnits += agg.units;
        bucket.cancelledOrdersCount += 1;
      }
      if (isPartiallyRefunded) {
        bucket.partiallyRefundedSales += agg.sales;
        bucket.partiallyRefundedUnits += agg.units;
        bucket.partiallyRefundedOrdersCount += 1;
      }
    }
  }
}

// Reconstrói DailyMetric (account-level) e DailyItemMetric (per-item) na
// janela inteira. Idempotente: deleteMany seguido de createMany.
async function rebuildMetrics(args: {
  accountId: string;
  from: Date;
  to: Date;
  visitsByItemAndDay: Map<string, Map<string, number>>;
}): Promise<number> {
  const accountBuckets = new Map<string, AccountBucket>();
  const itemBuckets = new Map<string, Map<string, ItemBucket>>();

  // Pré-popula com zero pros dias da janela — chart precisa de continuidade
  // e DailyMetric exige row pra cada dia, mesmo sem vendas.
  const windowKeys = eachDayKeyInRange(args.from, args.to);
  for (const key of windowKeys) {
    accountBuckets.set(key, emptyAccountBucket(key));
  }

  const orders = await prisma.order.findMany({
    where: {
      accountId: args.accountId,
      paidAt: { gte: args.from, lte: args.to },
    },
    select: {
      paidAt: true,
      status: true,
      totalAmount: true,
      items: {
        select: { externalItemId: true, quantity: true, unitPrice: true },
      },
    },
  });

  const windowKeySet = new Set(windowKeys);
  const acceptDay = (k: string) => windowKeySet.has(k);
  applyOrdersToBuckets(orders, accountBuckets, itemBuckets, acceptDay);
  injectVisitsOnlyItems(itemBuckets, args.visitsByItemAndDay, acceptDay);

  const accountVisitsByDay = new Map<string, number>();
  for (const itemMap of args.visitsByItemAndDay.values()) {
    for (const [day, n] of itemMap) {
      accountVisitsByDay.set(day, (accountVisitsByDay.get(day) ?? 0) + n);
    }
  }

  await prisma.dailyMetric.deleteMany({
    where: {
      accountId: args.accountId,
      sku: null,
      date: { gte: args.from, lte: args.to },
    },
  });
  await prisma.dailyItemMetric.deleteMany({
    where: {
      accountId: args.accountId,
      date: { gte: args.from, lte: args.to },
    },
  });

  await prisma.dailyMetric.createMany({
    data: Array.from(accountBuckets.entries()).map(([key, bucket]) => ({
      accountId: args.accountId,
      date: bucket.date,
      sku: null,
      grossSales: bucket.grossSales,
      unitsSold: bucket.unitsSold,
      ordersCount: bucket.ordersCount,
      cancelledSales: bucket.cancelledSales,
      cancelledUnits: bucket.cancelledUnits,
      cancelledOrdersCount: bucket.cancelledOrdersCount,
      partiallyRefundedSales: bucket.partiallyRefundedSales,
      partiallyRefundedUnits: bucket.partiallyRefundedUnits,
      partiallyRefundedOrdersCount: bucket.partiallyRefundedOrdersCount,
      visits: accountVisitsByDay.get(key) ?? 0,
    })),
  });

  const itemRows = buildItemRows(args.accountId, itemBuckets, args.visitsByItemAndDay);
  if (itemRows.length > 0) {
    await prisma.dailyItemMetric.createMany({ data: itemRows });
  }

  return accountBuckets.size;
}

// Versão parcial: re-agrega só os dayKeys do set (incremental). Não toca em
// outras datas — preserva métricas de dias intocados, evita o pattern
// "synced com zero" que fossiliza dias antigos no /analise.
async function rebuildMetricsPartial(args: {
  accountId: string;
  touchedDays: Set<string>;
  visitsByItemAndDay: Map<string, Map<string, number>>;
}): Promise<number> {
  if (args.touchedDays.size === 0) return 0;

  const dayKeys = Array.from(args.touchedDays).sort();
  const dayDates = dayKeys.map((k) => startOfLocalDayFromKey(k));

  // Faixa min-max só pra reduzir o scan do Prisma; o filtro real é por
  // dayKey via `acceptDay` (handles gaps).
  const minDate = dayDates[0];
  const maxKey = dayKeys[dayKeys.length - 1];
  const maxEnd = endOfLocalDayFromKey(maxKey);

  const accountBuckets = new Map<string, AccountBucket>();
  const itemBuckets = new Map<string, Map<string, ItemBucket>>();
  for (const key of dayKeys) {
    accountBuckets.set(key, emptyAccountBucket(key));
  }

  const orders = await prisma.order.findMany({
    where: {
      accountId: args.accountId,
      paidAt: { gte: minDate, lte: maxEnd },
    },
    select: {
      paidAt: true,
      status: true,
      totalAmount: true,
      items: {
        select: { externalItemId: true, quantity: true, unitPrice: true },
      },
    },
  });

  const acceptDay = (k: string) => args.touchedDays.has(k);
  applyOrdersToBuckets(orders, accountBuckets, itemBuckets, acceptDay);
  injectVisitsOnlyItems(itemBuckets, args.visitsByItemAndDay, acceptDay);

  const accountVisitsByDay = new Map<string, number>();
  for (const itemMap of args.visitsByItemAndDay.values()) {
    for (const [day, n] of itemMap) {
      accountVisitsByDay.set(day, (accountVisitsByDay.get(day) ?? 0) + n);
    }
  }

  // Delete + recreate só nos dias tocados. `date: { in: dayDates }` casa a
  // exata data de início-do-dia local que guardamos.
  await prisma.dailyMetric.deleteMany({
    where: {
      accountId: args.accountId,
      sku: null,
      date: { in: dayDates },
    },
  });
  await prisma.dailyItemMetric.deleteMany({
    where: {
      accountId: args.accountId,
      date: { in: dayDates },
    },
  });

  await prisma.dailyMetric.createMany({
    data: Array.from(accountBuckets.entries()).map(([key, bucket]) => ({
      accountId: args.accountId,
      date: bucket.date,
      sku: null,
      grossSales: bucket.grossSales,
      unitsSold: bucket.unitsSold,
      ordersCount: bucket.ordersCount,
      cancelledSales: bucket.cancelledSales,
      cancelledUnits: bucket.cancelledUnits,
      cancelledOrdersCount: bucket.cancelledOrdersCount,
      partiallyRefundedSales: bucket.partiallyRefundedSales,
      partiallyRefundedUnits: bucket.partiallyRefundedUnits,
      partiallyRefundedOrdersCount: bucket.partiallyRefundedOrdersCount,
      visits: accountVisitsByDay.get(key) ?? 0,
    })),
  });

  const itemRows = buildItemRows(args.accountId, itemBuckets, args.visitsByItemAndDay);
  if (itemRows.length > 0) {
    await prisma.dailyItemMetric.createMany({ data: itemRows });
  }

  return accountBuckets.size;
}

// Garante row em itemBuckets pra items que tiveram visit > 0 mesmo sem
// venda na janela aceita. Permite a tabela "Desempenho dos seus anúncios"
// mostrar anúncios com cliques mas zero conversão (toggle "Incluir sem
// vendas"). Bucket fica com grossSales/units/ordersCount = 0; `buildItemRows`
// preenche `visits` a partir do mesmo `visitsByItemAndDay`.
function injectVisitsOnlyItems(
  itemBuckets: Map<string, Map<string, ItemBucket>>,
  visitsByItemAndDay: Map<string, Map<string, number>>,
  acceptDay: (key: string) => boolean,
): void {
  for (const [itemId, dayMap] of visitsByItemAndDay) {
    let bucketDayMap = itemBuckets.get(itemId);
    for (const [dayKey, visits] of dayMap) {
      if (visits <= 0) continue;
      if (!acceptDay(dayKey)) continue;
      if (!bucketDayMap) {
        bucketDayMap = new Map();
        itemBuckets.set(itemId, bucketDayMap);
      }
      if (!bucketDayMap.has(dayKey)) {
        bucketDayMap.set(dayKey, emptyAccountBucket(dayKey));
      }
    }
  }
}

function buildItemRows(
  accountId: string,
  itemBuckets: Map<string, Map<string, ItemBucket>>,
  visitsByItemAndDay: Map<string, Map<string, number>>,
): Array<{
  accountId: string;
  externalItemId: string;
  date: Date;
  grossSales: number;
  unitsSold: number;
  ordersCount: number;
  visits: number;
  cancelledSales: number;
  cancelledUnits: number;
  cancelledOrdersCount: number;
  partiallyRefundedSales: number;
  partiallyRefundedUnits: number;
  partiallyRefundedOrdersCount: number;
}> {
  const rows: Array<{
    accountId: string;
    externalItemId: string;
    date: Date;
    grossSales: number;
    unitsSold: number;
    ordersCount: number;
    visits: number;
    cancelledSales: number;
    cancelledUnits: number;
    cancelledOrdersCount: number;
    partiallyRefundedSales: number;
    partiallyRefundedUnits: number;
    partiallyRefundedOrdersCount: number;
  }> = [];
  for (const [itemId, dayMap] of itemBuckets) {
    const itemVisits = visitsByItemAndDay.get(itemId);
    for (const [dayKey, bucket] of dayMap) {
      rows.push({
        accountId,
        externalItemId: itemId,
        date: bucket.date,
        grossSales: bucket.grossSales,
        unitsSold: bucket.unitsSold,
        ordersCount: bucket.ordersCount,
        visits: itemVisits?.get(dayKey) ?? 0,
        cancelledSales: bucket.cancelledSales,
        cancelledUnits: bucket.cancelledUnits,
        cancelledOrdersCount: bucket.cancelledOrdersCount,
        partiallyRefundedSales: bucket.partiallyRefundedSales,
        partiallyRefundedUnits: bucket.partiallyRefundedUnits,
        partiallyRefundedOrdersCount: bucket.partiallyRefundedOrdersCount,
      });
    }
  }
  return rows;
}
