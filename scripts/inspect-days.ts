import "dotenv/config";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaClient } from "../src/generated/prisma/client";

async function main() {
  const url = process.env.DATABASE_URL ?? "file:./dev.db";
  const adapter = new PrismaBetterSqlite3({ url });
  const prisma = new PrismaClient({ adapter });

  const rows = await prisma.dailyMetric.findMany({
    where: { grossSales: { gt: 0 } },
    select: {
      date: true,
      grossSales: true,
      ordersCount: true,
      unitsSold: true,
      visits: true,
    },
    orderBy: { date: "asc" },
  });

  console.log("Days with grossSales > 0:");
  for (const r of rows) {
    console.log(
      `  ${r.date.toISOString().slice(0, 10)}  R$${r.grossSales.toFixed(2).padStart(10)}  ` +
        `orders=${String(r.ordersCount).padStart(3)}  units=${String(r.unitsSold).padStart(3)}  visits=${r.visits}`,
    );
  }

  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
