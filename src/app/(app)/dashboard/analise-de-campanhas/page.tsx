import { auth } from "@/auth";
import { AppTopbar } from "@/components/app-topbar";
import { prisma } from "@/lib/prisma";
import { CampaignsAnalytics } from "./campaigns-analytics";

export const dynamic = "force-dynamic";

// Statuses do painel ML que contam como venda (igual SALE_STATUSES no sync).
// Cancelled e partially_refunded entram na receita bruta — pra ficar
// consistente com a Análise Geral de Anúncios.
const SALE_STATUSES = new Set(["paid", "cancelled", "partially_refunded"]);

type Kpis = {
  revenue: number;
  units: number;
  ordersCount: number;
  visits: number;
  conversion: number | null;
  realizedMargin: number | null;
  plannedMargin: number | null;
  topSku: { sku: string; title: string; revenue: number } | null;
};

async function loadCampaignKpis(
  campaign: {
    startDate: Date;
    endDate: Date | null;
    items: Array<{ sku: string; title: string; salePrice: number; cost: number | null }>;
  },
  accountIds: string[],
): Promise<Kpis> {
  const skus = Array.from(new Set(campaign.items.map((i) => i.sku)));
  const windowEnd = campaign.endDate ?? new Date();
  if (skus.length === 0 || accountIds.length === 0) {
    return {
      revenue: 0,
      units: 0,
      ordersCount: 0,
      visits: 0,
      conversion: null,
      realizedMargin: null,
      plannedMargin: computePlannedMargin(campaign.items),
      topSku: null,
    };
  }

  const orderItems = await prisma.orderItem.findMany({
    where: {
      sku: { in: skus },
      order: {
        accountId: { in: accountIds },
        paidAt: { gte: campaign.startDate, lte: windowEnd },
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

  // sku é nullable em OrderItem (schema), mas o where `sku: { in: skus }` já
  // garante non-null aqui. Type guard pra Typescript estreitar.
  const valid = orderItems.filter(
    (oi): oi is typeof oi & { sku: string } =>
      oi.sku != null && SALE_STATUSES.has(oi.order.status),
  );

  let revenue = 0;
  let units = 0;
  const orderIds = new Set<string>();
  const skuAgg = new Map<string, { revenue: number; title: string }>();
  const externalItemIds = new Set<string>();
  for (const oi of valid) {
    const r = oi.unitPrice * oi.quantity;
    revenue += r;
    units += oi.quantity;
    orderIds.add(oi.order.id);
    const skuEntry = skuAgg.get(oi.sku);
    if (skuEntry) skuEntry.revenue += r;
    else skuAgg.set(oi.sku, { revenue: r, title: oi.title });
    externalItemIds.add(oi.externalItemId);
  }

  // Visits: pega de DailyItemMetric. Os externalItemIds são os MLBs que
  // venderam alguma quantidade do SKU da campanha. Pode incluir items que
  // têm múltiplas variações; ML não dá visits por variação, então o número
  // é aproximação ligeiramente superestimada.
  let visits = 0;
  if (externalItemIds.size > 0) {
    const vrows = await prisma.dailyItemMetric.findMany({
      where: {
        accountId: { in: accountIds },
        externalItemId: { in: Array.from(externalItemIds) },
        date: { gte: campaign.startDate, lte: windowEnd },
      },
      select: { visits: true },
    });
    visits = vrows.reduce((s, r) => s + r.visits, 0);
  }

  // Margem realizada: weighted por receita usando custo por SKU (CampaignItem).
  const costBySku = new Map<string, number>();
  for (const i of campaign.items) {
    if (i.cost != null) costBySku.set(i.sku, i.cost);
  }
  let revenueWithCost = 0;
  let costTotal = 0;
  for (const oi of valid) {
    const c = costBySku.get(oi.sku);
    if (c == null) continue;
    revenueWithCost += oi.unitPrice * oi.quantity;
    costTotal += c * oi.quantity;
  }
  const realizedMargin =
    revenueWithCost > 0 ? (revenueWithCost - costTotal) / revenueWithCost : null;

  // Top SKU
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

  return {
    revenue,
    units,
    ordersCount: orderIds.size,
    visits,
    conversion: visits > 0 ? orderIds.size / visits : null,
    realizedMargin,
    plannedMargin: computePlannedMargin(campaign.items),
    topSku,
  };
}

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

export default async function AnaliseDeCampanhasPage() {
  const session = await auth();
  const user = session!.user;

  const [campaigns, accounts, sellers] = await Promise.all([
    prisma.campaign.findMany({
      where: { userId: user.id },
      orderBy: { startDate: "desc" },
      include: {
        items: true,
        sellers: {
          include: { seller: { select: { id: true, name: true, active: true } } },
        },
      },
    }),
    prisma.integrationAccount.findMany({
      where: { userId: user.id, status: "CONNECTED" },
      select: { id: true },
    }),
    prisma.seller.findMany({
      where: { userId: user.id, active: true },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
  ]);

  const accountIds = accounts.map((a) => a.id);

  const enriched = await Promise.all(
    campaigns.map(async (c) => ({
      id: c.id,
      name: c.name,
      productFamily: c.productFamily,
      status: c.status,
      startDate: c.startDate.toISOString().slice(0, 10),
      endDate: c.endDate?.toISOString().slice(0, 10) ?? null,
      itemsCount: c.items.length,
      sellers: c.sellers.map((cs) => ({
        id: cs.seller.id,
        name: cs.seller.name,
        active: cs.seller.active,
      })),
      kpis: await loadCampaignKpis(
        { startDate: c.startDate, endDate: c.endDate, items: c.items },
        accountIds,
      ),
    })),
  );

  return (
    <>
      <AppTopbar
        title="Análise de Campanhas"
        user={{ name: user.name, email: user.email }}
        backHref="/dashboard"
        parents={[{ label: "Dashboard", href: "/dashboard" }]}
      />
      <main className="flex-1 space-y-6 p-6">
        <CampaignsAnalytics initial={enriched} sellers={sellers} />
      </main>
    </>
  );
}
