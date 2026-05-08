import "dotenv/config";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaClient } from "../src/generated/prisma/client";

async function main() {
  const url = process.env.DATABASE_URL ?? "file:./dev.db";
  const adapter = new PrismaBetterSqlite3({ url });
  const prisma = new PrismaClient({ adapter });

  const accounts = await prisma.integrationAccount.findMany({
    select: {
      id: true,
      label: true,
      provider: true,
      externalAccountId: true,
      lastSyncAt: true,
      lastSyncError: true,
      _count: {
        select: { orders: true, metrics: true },
      },
    },
    orderBy: { createdAt: "asc" },
  });

  for (const account of accounts) {
    console.log(
      `\n=== ${account.provider} · ${account.label} (${account.externalAccountId}) ===`,
    );
    console.log(`  account.id        : ${account.id}`);
    console.log(`  lastSyncAt        : ${account.lastSyncAt?.toISOString() ?? "—"}`);
    console.log(`  lastSyncError     : ${account.lastSyncError ?? "—"}`);
    console.log(`  Orders            : ${account._count.orders}`);
    console.log(`  DailyMetric rows  : ${account._count.metrics}`);

    const nonZero = await prisma.dailyMetric.count({
      where: { accountId: account.id, grossSales: { gt: 0 } },
    });
    const totalGross = await prisma.dailyMetric.aggregate({
      where: { accountId: account.id },
      _sum: { grossSales: true, unitsSold: true, ordersCount: true, visits: true },
    });
    console.log(`  Days w/ sales > 0 : ${nonZero}`);
    console.log(`  Σ grossSales      : R$ ${(totalGross._sum.grossSales ?? 0).toFixed(2)}`);
    console.log(`  Σ unitsSold       : ${totalGross._sum.unitsSold ?? 0}`);
    console.log(`  Σ ordersCount     : ${totalGross._sum.ordersCount ?? 0}`);
    console.log(`  Σ visits          : ${totalGross._sum.visits ?? 0}`);

    const sample = await prisma.order.findMany({
      where: { accountId: account.id },
      select: {
        externalOrderId: true,
        status: true,
        totalAmount: true,
        paidAt: true,
        createdAtRemote: true,
      },
      orderBy: { createdAtRemote: "desc" },
      take: 3,
    });
    if (sample.length > 0) {
      console.log(`  Sample (most recent 3):`);
      for (const o of sample) {
        console.log(
          `    ML#${o.externalOrderId.padEnd(15)} ${o.status.padEnd(12)} ` +
            `R$${o.totalAmount.toFixed(2).padStart(9)}  ` +
            `paidAt=${o.paidAt?.toISOString() ?? "null"}  ` +
            `created=${o.createdAtRemote.toISOString()}`,
        );
      }
    }
  }

  if (accounts.length === 0) console.log("Nenhuma IntegrationAccount.");

  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
