import { prisma } from "@/lib/prisma";
import { mlFetch } from "@/lib/ml-fetch";
import {
  eachDayKeyInRange,
  shiftDaysKey,
  startOfLocalDayFromKey,
  toDateKey,
} from "@/lib/tz";

const ORDERS_PAGE_SIZE = 50;
const ORDERS_MAX_OFFSET = 1000; // ML hard limit per query window
const ITEMS_PAGE_SIZE = 100; // ML aceita até 100 em /users/.../items/search
const ITEMS_MULTIGET_CHUNK = 20; // ML aceita até 20 em /items?ids=...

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

export type SyncResult = {
  ordersSynced: number;
  uniqueItems: number;
  daysAggregated: number;
  fromDate: string;
  toDate: string;
  /** True quando atingimos o cap de 1000 orders por window do ML — janela
   * provavelmente tem mais vendas que ficaram de fora. V2: window splitting. */
  hitOrdersCap: boolean;
};

export async function syncAccount(
  accountId: string,
  opts: { from: Date; to: Date },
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

  const fromIso = opts.from.toISOString();
  const toIso = opts.to.toISOString();

  try {
    await pruneOldData(account.id);

    const { orders, hitCap } = await fetchAllOrders({
      account,
      sellerId: account.externalAccountId,
      from: fromIso,
      to: toIso,
    });

    await upsertOrders(account.id, orders);

    // Denominador de visits/conversion = items ativos hoje ∪ items que
    // venderam no período (pra cobrir os que foram pausados depois da venda).
    // Derivamos do DB (não do array `orders`) porque syncs antigas podem ter
    // deixado items na janela que o cap de 1000 do ML não trouxe agora — sem
    // isso, FK do DailyItemMetric → MlItem quebra no rebuild.
    const dbItemRows = await prisma.orderItem.findMany({
      where: {
        order: {
          accountId: account.id,
          paidAt: { gte: opts.from, lte: opts.to },
        },
      },
      select: { externalItemId: true, title: true },
    });
    const orderedItemIds = new Set<string>();
    const fallbackTitles = new Map<string, string>();
    for (const row of dbItemRows) {
      orderedItemIds.add(row.externalItemId);
      // last-write-wins é OK — Prisma scan order é determinístico, e o título
      // só é fallback se multiget falhar pra esse item.
      fallbackTitles.set(row.externalItemId, row.title);
    }
    const activeItemIds = await fetchActiveItemIds({
      account,
      sellerId: account.externalAccountId,
    });
    const itemIds = new Set<string>([...orderedItemIds, ...activeItemIds]);
    const itemIdList = Array.from(itemIds);

    // Metadata snapshot pra UI (thumbnail, permalink, título atual). FK do
    // DailyItemMetric exige MlItem, então persistimos antes do rebuild.
    const metadata = await fetchItemMetadata({
      account,
      itemIds: itemIdList,
    });
    await upsertMlItems(account.id, itemIdList, metadata, fallbackTitles);

    const visitsByItemAndDay = await fetchVisitsByDay({
      account,
      itemIds: itemIdList,
      from: opts.from,
      to: opts.to,
    });

    const daysAggregated = await rebuildMetrics({
      accountId: account.id,
      from: opts.from,
      to: opts.to,
      visitsByItemAndDay,
    });

    await prisma.integrationAccount.update({
      where: { id: account.id },
      data: { lastSyncAt: new Date(), lastSyncError: null },
    });

    return {
      ordersSynced: orders.length,
      uniqueItems: itemIds.size,
      daysAggregated,
      fromDate: toDateKey(opts.from),
      toDate: toDateKey(opts.to),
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

async function fetchAllOrders(args: {
  account: Parameters<typeof mlFetch>[0];
  sellerId: string;
  from: string;
  to: string;
}): Promise<{ orders: MlOrder[]; hitCap: boolean }> {
  const all: MlOrder[] = [];
  let offset = 0;
  let hitCap = false;
  while (true) {
    const params = new URLSearchParams({
      seller: args.sellerId,
      // Sem filtro de status — o painel ML conta paid + cancelled como
      // "vendas brutas" (e mostra cancelled separado). Filtramos por status
      // no rebuildMetrics. Statuses como confirmed/payment_required entram no
      // Order mas não somam em métricas.
      "order.date_created.from": args.from,
      "order.date_created.to": args.to,
      // date_desc garante que se a janela tiver > 1000 vendas, pegamos as
      // mais recentes primeiro (que é o que o usuário quer ver no dashboard).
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
      // TODO V2: split window in smaller date ranges to capture everything.
      hitCap = page.paging.total > ORDERS_MAX_OFFSET;
      break;
    }
  }
  return { orders: all, hitCap };
}

// Lista todos os items ativos do seller (MLB...). Sem cap — quantidade é
// bounded em ordem de centenas pra um seller típico, e cada chamada retorna
// só IDs (payload pequeno). É o set base do denominador de visits/conversion;
// `syncAccount` faz union com os items das orders no período pra cobrir items
// pausados após uma venda.
async function fetchActiveItemIds(args: {
  account: Parameters<typeof mlFetch>[0];
  sellerId: string;
}): Promise<string[]> {
  const all: string[] = [];
  let offset = 0;
  while (true) {
    const params = new URLSearchParams({
      status: "active",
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

async function upsertOrders(accountId: string, orders: MlOrder[]) {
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
}

// Visitas per-item por dia. Antes essa função somava cross-itens em um único
// Map<day,total> — agora preserva a granularidade per-item pra alimentar
// `DailyItemMetric`. O total agregado por dia é derivado em `rebuildMetrics`.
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

  const perItem = new Map<string, Map<string, number>>();
  for (const itemId of args.itemIds) {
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
  }
  return perItem;
}

// Statuses que o painel ML conta como "venda" no bruto (paid + cancelled).
// Cancelled também alimenta os campos cancelled* (são um subconjunto do bruto,
// não um deduto). Outras statuses (confirmed, payment_required, invalid) ficam
// salvas no Order mas não somam em métricas.
const SALE_STATUSES = new Set(["paid", "cancelled"]);

// Reconstrói DailyMetric (account-level) e DailyItemMetric (per-item) na
// janela. Ambas idempotentes: deleteMany seguido de createMany.
//
// Discrepância intencional: DailyMetric.grossSales usa `Order.totalAmount`
// (inclui frete, igual ao painel ML); DailyItemMetric.grossSales usa
// `unitPrice * quantity` (não dá pra splitar frete entre items do mesmo
// pedido). Soma da coluna "Vendas Brutas" da tabela de anúncios pode ficar
// um pouco abaixo do card "Vendas Brutas" — esse é o esperado.
async function rebuildMetrics(args: {
  accountId: string;
  from: Date;
  to: Date;
  visitsByItemAndDay: Map<string, Map<string, number>>;
}): Promise<number> {
  type AccountBucket = {
    date: Date;
    grossSales: number;
    unitsSold: number;
    ordersCount: number;
    cancelledSales: number;
    cancelledUnits: number;
    cancelledOrdersCount: number;
  };

  type ItemBucket = AccountBucket;

  const accountBuckets = new Map<string, AccountBucket>();
  // itemBuckets[itemId][dayKey] = ItemBucket
  const itemBuckets = new Map<string, Map<string, ItemBucket>>();

  // Days frame so empty days still get a row (chart needs continuity).
  // Tudo em APP_TZ — o key é YYYY-MM-DD em America/Sao_Paulo e a data
  // gravada é o instante UTC da meia-noite local desse dia.
  for (const key of eachDayKeyInRange(args.from, args.to)) {
    accountBuckets.set(key, {
      date: startOfLocalDayFromKey(key),
      grossSales: 0,
      unitsSold: 0,
      ordersCount: 0,
      cancelledSales: 0,
      cancelledUnits: 0,
      cancelledOrdersCount: 0,
    });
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

  for (const order of orders) {
    if (!order.paidAt) continue;
    if (!SALE_STATUSES.has(order.status)) continue;
    const dayKey = toDateKey(order.paidAt);
    const accountBucket = accountBuckets.get(dayKey);
    if (!accountBucket) continue;

    const isCancelled = order.status === "cancelled";

    // Account-level: agrega no totalAmount do order (inclui frete).
    const totalUnits = order.items.reduce((s, i) => s + i.quantity, 0);
    accountBucket.grossSales += order.totalAmount;
    accountBucket.ordersCount += 1;
    accountBucket.unitsSold += totalUnits;
    if (isCancelled) {
      accountBucket.cancelledSales += order.totalAmount;
      accountBucket.cancelledOrdersCount += 1;
      accountBucket.cancelledUnits += totalUnits;
    }

    // Per-item: deduplica externalItemId no mesmo pedido (variações com mesmo
    // pai contam como 1 ordersCount), mas soma units/sales nas linhas todas.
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
        bucket = {
          date: startOfLocalDayFromKey(dayKey),
          grossSales: 0,
          unitsSold: 0,
          ordersCount: 0,
          cancelledSales: 0,
          cancelledUnits: 0,
          cancelledOrdersCount: 0,
        };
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
    }
  }

  // Soma cross-itens das visitas por dia → alimenta DailyMetric.visits.
  const accountVisitsByDay = new Map<string, number>();
  for (const itemMap of args.visitsByItemAndDay.values()) {
    for (const [day, n] of itemMap) {
      accountVisitsByDay.set(day, (accountVisitsByDay.get(day) ?? 0) + n);
    }
  }

  // Idempotent rebuild: derruba a janela atual e recria.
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
      visits: accountVisitsByDay.get(key) ?? 0,
    })),
  });

  // Per-item: só items que tiveram pelo menos 1 venda no período recebem
  // linhas em DailyItemMetric. Visitas vêm do mapa per-item (zero quando
  // o item não estava no time_window).
  const itemRows: Array<{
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
  }> = [];
  for (const [itemId, dayMap] of itemBuckets) {
    const itemVisits = args.visitsByItemAndDay.get(itemId);
    for (const [dayKey, bucket] of dayMap) {
      itemRows.push({
        accountId: args.accountId,
        externalItemId: itemId,
        date: bucket.date,
        grossSales: bucket.grossSales,
        unitsSold: bucket.unitsSold,
        ordersCount: bucket.ordersCount,
        visits: itemVisits?.get(dayKey) ?? 0,
        cancelledSales: bucket.cancelledSales,
        cancelledUnits: bucket.cancelledUnits,
        cancelledOrdersCount: bucket.cancelledOrdersCount,
      });
    }
  }
  if (itemRows.length > 0) {
    await prisma.dailyItemMetric.createMany({ data: itemRows });
  }

  return accountBuckets.size;
}
