import "dotenv/config";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaClient } from "../src/generated/prisma/client";
import {
  eachDayKeyInRange,
  endOfLocalDayFromKey,
  startOfLocalDayFromKey,
  toDateKey,
} from "../src/lib/tz";

// Uso: npx tsx scripts/inspect-period.ts <fromKey> <toKey> [accountId?]
// Ex.:  npx tsx scripts/inspect-period.ts 2026-05-01 2026-05-07
//
// Imita o /api/metrics: lê DailyMetric (sku=null) entre [from, to] em APP_TZ,
// agrega entre contas (ou filtra por accountId), e imprime os mesmos totais
// que aparecem nos cards do dashboard.

function fmtBRL(n: number): string {
  return n.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: 2,
  });
}

function fmtPct(n: number): string {
  return `${(n * 100).toFixed(2)}%`;
}

async function main() {
  const [fromKey, toKey, accountId] = process.argv.slice(2);
  if (!fromKey || !toKey) {
    console.error("Uso: npx tsx scripts/inspect-period.ts <fromKey> <toKey> [accountId?]");
    process.exit(1);
  }

  const url = process.env.DATABASE_URL ?? "file:./dev.db";
  const adapter = new PrismaBetterSqlite3({ url });
  const prisma = new PrismaClient({ adapter });

  const from = startOfLocalDayFromKey(fromKey);
  const to = endOfLocalDayFromKey(toKey);

  const accounts = await prisma.integrationAccount.findMany({
    where: accountId ? { id: accountId } : {},
    select: { id: true, label: true, provider: true },
  });
  if (accounts.length === 0) {
    console.error("Nenhuma conta encontrada.");
    process.exit(1);
  }
  console.log(
    `Contas (${accounts.length}): ${accounts.map((a) => `${a.label} [${a.provider}]`).join(", ")}`,
  );
  console.log(`Janela APP_TZ: ${fromKey} → ${toKey}`);
  console.log(`Janela UTC:    ${from.toISOString()} → ${to.toISOString()}`);
  console.log("");

  const rows = await prisma.dailyMetric.findMany({
    where: {
      accountId: { in: accounts.map((a) => a.id) },
      sku: null,
      date: { gte: from, lte: to },
    },
    orderBy: { date: "asc" },
  });

  // Bucket por dia + totais.
  const byDay = new Map<string, {
    grossSales: number;
    unitsSold: number;
    ordersCount: number;
    visits: number;
    cancelledSales: number;
    cancelledOrdersCount: number;
  }>();
  for (const key of eachDayKeyInRange(from, to)) {
    byDay.set(key, {
      grossSales: 0,
      unitsSold: 0,
      ordersCount: 0,
      visits: 0,
      cancelledSales: 0,
      cancelledOrdersCount: 0,
    });
  }
  for (const r of rows) {
    const key = toDateKey(r.date);
    const point = byDay.get(key);
    if (!point) continue;
    point.grossSales += r.grossSales;
    point.unitsSold += r.unitsSold;
    point.ordersCount += r.ordersCount;
    point.visits += r.visits;
    point.cancelledSales += r.cancelledSales;
    point.cancelledOrdersCount += r.cancelledOrdersCount;
  }

  console.log("Por dia:");
  for (const [key, p] of byDay) {
    console.log(
      `  ${key}  ${fmtBRL(p.grossSales).padStart(13)}  ` +
        `orders=${String(p.ordersCount).padStart(3)}  units=${String(p.unitsSold).padStart(3)}  ` +
        `visits=${String(p.visits).padStart(5)}  cancel=${p.cancelledOrdersCount}/${fmtBRL(p.cancelledSales)}`,
    );
  }
  console.log("");

  // Totais (mesma fórmula do totalsFromSeries / pointWithDerived).
  const totals = Array.from(byDay.values()).reduce(
    (acc, p) => ({
      grossSales: acc.grossSales + p.grossSales,
      unitsSold: acc.unitsSold + p.unitsSold,
      ordersCount: acc.ordersCount + p.ordersCount,
      visits: acc.visits + p.visits,
      cancelledSales: acc.cancelledSales + p.cancelledSales,
      cancelledOrdersCount: acc.cancelledOrdersCount + p.cancelledOrdersCount,
    }),
    { grossSales: 0, unitsSold: 0, ordersCount: 0, visits: 0, cancelledSales: 0, cancelledOrdersCount: 0 },
  );
  const avgPrice = totals.unitsSold > 0 ? totals.grossSales / totals.unitsSold : 0;
  const conversion = totals.visits > 0 ? totals.ordersCount / totals.visits : 0;

  console.log("Cards do dashboard (mesmo cálculo do /analise):");
  console.log(`  Vendas Brutas:        ${fmtBRL(totals.grossSales)}`);
  console.log(`  Unidades Vendidas:    ${totals.unitsSold}`);
  console.log(`  Quantidade de Vendas: ${totals.ordersCount}`);
  console.log(`  Preço Médio:          ${fmtBRL(avgPrice)}`);
  console.log(`  Visitas:              ${totals.visits}`);
  console.log(`  Conversão:            ${fmtPct(conversion)}`);
  console.log(`  Vendas Canceladas:    ${totals.cancelledOrdersCount}`);
  console.log(`  Valor Cancelado:      ${fmtBRL(totals.cancelledSales)}`);

  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
