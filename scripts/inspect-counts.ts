import "dotenv/config";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaClient } from "../src/generated/prisma/client";

async function main() {
  const url = process.env.DATABASE_URL ?? "file:./dev.db";
  const adapter = new PrismaBetterSqlite3({ url });
  const prisma = new PrismaClient({ adapter });

  const [orderCount, itemCount, dailyCount, mlItemCount, dailyItemCount, accounts] = await Promise.all([
    prisma.order.count(),
    prisma.orderItem.count(),
    prisma.dailyMetric.count(),
    prisma.mlItem.count(),
    prisma.dailyItemMetric.count(),
    prisma.integrationAccount.findMany({
      select: { id: true, label: true, status: true, lastSyncAt: true, lastSyncError: true },
    }),
  ]);

  console.log(`DB: ${url}`);
  console.log(`Order:           ${orderCount}`);
  console.log(`OrderItem:       ${itemCount}`);
  console.log(`DailyMetric:     ${dailyCount}`);
  console.log(`MlItem:          ${mlItemCount}`);
  console.log(`DailyItemMetric: ${dailyItemCount}`);
  console.log("");
  console.log("Accounts:");
  for (const a of accounts) {
    console.log(
      `  [${a.status}] ${a.label}  lastSync=${a.lastSyncAt?.toISOString() ?? "never"}  err=${a.lastSyncError ?? "—"}`,
    );
  }

  if (orderCount > 0) {
    const earliest = await prisma.order.findFirst({
      orderBy: { paidAt: "asc" },
      select: { paidAt: true, externalOrderId: true, status: true },
    });
    const latest = await prisma.order.findFirst({
      orderBy: { paidAt: "desc" },
      select: { paidAt: true, externalOrderId: true, status: true },
    });
    console.log("");
    console.log(`Earliest order: ${earliest?.paidAt?.toISOString()}  ${earliest?.externalOrderId} [${earliest?.status}]`);
    console.log(`Latest order:   ${latest?.paidAt?.toISOString()}  ${latest?.externalOrderId} [${latest?.status}]`);

    // Status breakdown
    const byStatus = await prisma.order.groupBy({
      by: ["status"],
      _count: { _all: true },
      _sum: { totalAmount: true },
    });
    console.log("");
    console.log("Order status breakdown:");
    for (const s of byStatus) {
      console.log(`  ${s.status.padEnd(20)}  count=${s._count._all}  total=R$ ${s._sum.totalAmount?.toFixed(2)}`);
    }
  }

  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
