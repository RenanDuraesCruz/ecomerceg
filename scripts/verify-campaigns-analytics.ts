import "dotenv/config";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaClient } from "../src/generated/prisma/client";
import {
  endOfLocalDayFromKey,
  shiftDaysKey,
  startOfLocalDayFromKey,
  toDateKey,
} from "../src/lib/tz";

// Replica a regra do sync (paid + cancelled + partially_refunded).
const SALE_STATUSES = new Set(["paid", "cancelled", "partially_refunded"]);

async function main() {
  const url = process.env.DATABASE_URL ?? "file:./dev.db";
  const prisma = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url }) });

  // Janela: últimos 30 dias terminando ontem (mesmo default do /analise).
  const todayKey = toDateKey(new Date());
  const fromKey = shiftDaysKey(todayKey, -30);
  const toKey = shiftDaysKey(todayKey, -1);
  const from = startOfLocalDayFromKey(fromKey);
  const to = endOfLocalDayFromKey(toKey);

  console.log(`Janela: ${fromKey} → ${toKey}\n`);

  const campaigns = await prisma.campaign.findMany({
    include: { items: { select: { sku: true } } },
  });

  const accounts = await prisma.integrationAccount.findMany({
    where: { status: "CONNECTED" },
    select: { id: true },
  });
  const accountIds = accounts.map((a) => a.id);

  for (const c of campaigns) {
    const skus = Array.from(new Set(c.items.map((i) => i.sku)));
    if (skus.length === 0) {
      console.log(`[${c.name}] sem items, pula.`);
      continue;
    }

    // Algoritmo A — réplica do /api/campaigns/analytics.
    const aOrderItems = await prisma.orderItem.findMany({
      where: {
        sku: { in: skus },
        order: {
          accountId: { in: accountIds },
          paidAt: { gte: from, lte: to },
        },
      },
      select: {
        sku: true,
        quantity: true,
        unitPrice: true,
        order: { select: { id: true, status: true } },
      },
    });
    const aValid = aOrderItems.filter(
      (oi) => oi.sku != null && SALE_STATUSES.has(oi.order.status),
    );
    let aRevenue = 0;
    let aUnits = 0;
    const aOrderIds = new Set<string>();
    for (const oi of aValid) {
      aRevenue += oi.unitPrice * oi.quantity;
      aUnits += oi.quantity;
      aOrderIds.add(oi.order.id);
    }

    // Algoritmo B — réplica do /api/metrics branch SKU (loadSeriesBySkus).
    const bOrders = await prisma.order.findMany({
      where: {
        accountId: { in: accountIds },
        paidAt: { gte: from, lte: to },
        items: { some: { sku: { in: skus } } },
      },
      select: {
        id: true,
        status: true,
        items: {
          where: { sku: { in: skus } },
          select: { quantity: true, unitPrice: true },
        },
      },
    });
    let bRevenue = 0;
    let bUnits = 0;
    const bOrderIds = new Set<string>();
    for (const order of bOrders) {
      if (!SALE_STATUSES.has(order.status)) continue;
      let orderGross = 0;
      let orderUnits = 0;
      for (const it of order.items) {
        orderGross += it.unitPrice * it.quantity;
        orderUnits += it.quantity;
      }
      bRevenue += orderGross;
      bUnits += orderUnits;
      bOrderIds.add(order.id);
    }

    const diffRevenue = aRevenue - bRevenue;
    const diffUnits = aUnits - bUnits;
    const diffOrders = aOrderIds.size - bOrderIds.size;
    const status = diffRevenue === 0 && diffUnits === 0 && diffOrders === 0 ? "✓" : "✗";

    console.log(`[${c.name}] (${skus.length} SKUs)`);
    console.log(`  /api/campaigns/analytics  R$ ${aRevenue.toFixed(2)} · ${aUnits} u · ${aOrderIds.size} pedidos`);
    console.log(`  /api/metrics branch SKU   R$ ${bRevenue.toFixed(2)} · ${bUnits} u · ${bOrderIds.size} pedidos`);
    console.log(`  diff                      R$ ${diffRevenue.toFixed(2)} · ${diffUnits} u · ${diffOrders} pedidos   ${status}\n`);
  }

  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
