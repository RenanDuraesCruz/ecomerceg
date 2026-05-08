import "dotenv/config";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaClient } from "../src/generated/prisma/client";
import {
  endOfLocalDayFromKey,
  startOfLocalDayFromKey,
} from "../src/lib/tz";

// Imita o /api/metrics/items: agrega DailyItemMetric e mostra top 10 + totais.

async function main() {
  const [fromKey, toKey] = process.argv.slice(2);
  if (!fromKey || !toKey) {
    console.error("Uso: npx tsx scripts/inspect-items-period.ts <fromKey> <toKey>");
    process.exit(1);
  }

  const url = process.env.DATABASE_URL ?? "file:./dev.db";
  const adapter = new PrismaBetterSqlite3({ url });
  const prisma = new PrismaClient({ adapter });

  const from = startOfLocalDayFromKey(fromKey);
  const to = endOfLocalDayFromKey(toKey);

  const rows = await prisma.dailyItemMetric.findMany({
    where: { date: { gte: from, lte: to } },
  });

  const itemsAggMap = new Map<string, {
    accountId: string;
    externalItemId: string;
    grossSales: number;
    unitsSold: number;
    ordersCount: number;
    visits: number;
  }>();
  for (const r of rows) {
    const key = `${r.accountId}:${r.externalItemId}`;
    let agg = itemsAggMap.get(key);
    if (!agg) {
      agg = {
        accountId: r.accountId,
        externalItemId: r.externalItemId,
        grossSales: 0,
        unitsSold: 0,
        ordersCount: 0,
        visits: 0,
      };
      itemsAggMap.set(key, agg);
    }
    agg.grossSales += r.grossSales;
    agg.unitsSold += r.unitsSold;
    agg.ordersCount += r.ordersCount;
    agg.visits += r.visits;
  }

  const sorted = Array.from(itemsAggMap.values()).sort((a, b) => b.grossSales - a.grossSales);
  const totals = sorted.reduce(
    (acc, it) => ({
      grossSales: acc.grossSales + it.grossSales,
      unitsSold: acc.unitsSold + it.unitsSold,
      ordersCount: acc.ordersCount + it.ordersCount,
      visits: acc.visits + it.visits,
    }),
    { grossSales: 0, unitsSold: 0, ordersCount: 0, visits: 0 },
  );

  console.log(`Janela: ${fromKey} → ${toKey}`);
  console.log(`Items com vendas: ${sorted.length}`);
  console.log("");
  console.log("Top 10 por Vendas Brutas:");
  const ids = sorted.slice(0, 10).map((s) => ({ accountId: s.accountId, externalItemId: s.externalItemId }));
  const meta = await prisma.mlItem.findMany({
    where: { OR: ids },
    select: { accountId: true, externalItemId: true, title: true },
  });
  const titleByKey = new Map(meta.map((m) => [`${m.accountId}:${m.externalItemId}`, m.title]));

  for (const s of sorted.slice(0, 10)) {
    const k = `${s.accountId}:${s.externalItemId}`;
    const title = (titleByKey.get(k) ?? s.externalItemId).slice(0, 60);
    const share = totals.grossSales > 0 ? (s.grossSales / totals.grossSales) * 100 : 0;
    console.log(
      `  ${s.externalItemId}  R$${s.grossSales.toFixed(2).padStart(9)}  ` +
        `${share.toFixed(1).padStart(5)}%  ` +
        `orders=${String(s.ordersCount).padStart(3)}  visits=${String(s.visits).padStart(5)}  ${title}`,
    );
  }

  console.log("");
  console.log("Totais (somatório dos items):");
  console.log(`  Vendas Brutas:  R$ ${totals.grossSales.toFixed(2)}`);
  console.log(`  Pedidos:        ${totals.ordersCount}`);
  console.log(`  Unidades:       ${totals.unitsSold}`);
  console.log(`  Visitas:        ${totals.visits}`);

  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
