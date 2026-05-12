import "dotenv/config";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaClient } from "../src/generated/prisma/client";
import { startOfLocalDayFromKey, endOfLocalDayFromKey } from "../src/lib/tz";

async function main() {
  const url = process.env.DATABASE_URL ?? "file:./dev.db";
  const prisma = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url }) });

  const from = startOfLocalDayFromKey("2026-02-01");
  const to = endOfLocalDayFromKey("2026-05-11");

  const rows = await prisma.dailyMetric.findMany({
    where: { date: { gte: from, lte: to }, sku: null },
    select: {
      grossSales: true,
      cancelledSales: true,
      partiallyRefundedSales: true,
      partiallyRefundedOrdersCount: true,
    },
  });

  let g = 0,
    c = 0,
    pr = 0,
    prCount = 0;
  for (const r of rows) {
    g += r.grossSales;
    c += r.cancelledSales;
    pr += r.partiallyRefundedSales;
    prCount += r.partiallyRefundedOrdersCount;
  }
  const net = g - c - pr;

  console.log(`Período: 2026-02-01 → 2026-05-11`);
  console.log(`Vendas Brutas:        R$ ${g.toFixed(2)}`);
  console.log(`Cancelados:           R$ ${c.toFixed(2)}`);
  console.log(`Parc. Reembolsado:    R$ ${pr.toFixed(2)} (${prCount} orders)`);
  console.log(`────────────────────────────────────`);
  console.log(`VENDAS LÍQUIDAS:      R$ ${net.toFixed(2)}`);

  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
