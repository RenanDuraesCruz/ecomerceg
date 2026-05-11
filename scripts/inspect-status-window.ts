import "dotenv/config";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaClient } from "../src/generated/prisma/client";
import { startOfLocalDayFromKey, endOfLocalDayFromKey, toDateKey } from "../src/lib/tz";

async function main() {
  const url = process.env.DATABASE_URL ?? "file:./dev.db";
  const prisma = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url }) });

  const from = startOfLocalDayFromKey("2026-02-01");
  const to = endOfLocalDayFromKey("2026-05-10");

  console.log(`Janela APP_TZ: 2026-02-01 → 2026-05-10`);
  console.log(`Janela UTC:    ${from.toISOString()} → ${to.toISOString()}\n`);

  // Por paidAt (= date_closed ?? date_created) — o que /analise usa
  const byPaidAt = await prisma.order.groupBy({
    by: ["status"],
    where: { paidAt: { gte: from, lte: to } },
    _count: { _all: true },
    _sum: { totalAmount: true },
    orderBy: { status: "asc" },
  });
  console.log("Por paidAt (anchor /analise):");
  let paidAtTotal = 0;
  for (const r of byPaidAt) {
    const sum = r._sum.totalAmount ?? 0;
    console.log(`  ${r.status.padEnd(22)} count=${r._count._all}  R$ ${sum.toFixed(2)}`);
    paidAtTotal += r._count._all;
  }
  console.log(`  TOTAL = ${paidAtTotal}\n`);

  // Por createdAtRemote (= date_created) — o que ML painel provavelmente usa
  const byCreated = await prisma.order.groupBy({
    by: ["status"],
    where: { createdAtRemote: { gte: from, lte: to } },
    _count: { _all: true },
    _sum: { totalAmount: true },
    orderBy: { status: "asc" },
  });
  console.log("Por createdAtRemote (date_created):");
  let createdTotal = 0;
  for (const r of byCreated) {
    const sum = r._sum.totalAmount ?? 0;
    console.log(`  ${r.status.padEnd(22)} count=${r._count._all}  R$ ${sum.toFixed(2)}`);
    createdTotal += r._count._all;
  }
  console.log(`  TOTAL = ${createdTotal}\n`);

  // Orders no window por paidAt mas FORA por createdAtRemote
  const onlyInPaidAt = await prisma.order.count({
    where: {
      paidAt: { gte: from, lte: to },
      OR: [
        { createdAtRemote: { lt: from } },
        { createdAtRemote: { gt: to } },
      ],
    },
  });
  // Orders no window por createdAtRemote mas FORA por paidAt
  const onlyInCreated = await prisma.order.count({
    where: {
      createdAtRemote: { gte: from, lte: to },
      OR: [{ paidAt: { lt: from } }, { paidAt: { gt: to } }, { paidAt: null }],
    },
  });
  console.log(`Orders só no paidAt (não no createdAtRemote): ${onlyInPaidAt}`);
  console.log(`Orders só no createdAtRemote (não no paidAt): ${onlyInCreated}\n`);

  // Mostra as orders só-no-createdAtRemote pra inspeção
  const shifted = await prisma.order.findMany({
    where: {
      createdAtRemote: { gte: from, lte: to },
      OR: [{ paidAt: { lt: from } }, { paidAt: { gt: to } }, { paidAt: null }],
    },
    select: {
      externalOrderId: true,
      status: true,
      totalAmount: true,
      paidAt: true,
      createdAtRemote: true,
    },
    orderBy: { createdAtRemote: "desc" },
  });
  if (shifted.length > 0) {
    console.log(`Orders incluídas só pelo createdAtRemote:`);
    for (const r of shifted) {
      console.log(
        `  ${r.externalOrderId} | ${r.status.padEnd(22)} | R$ ${r.totalAmount.toFixed(2)} | created=${r.createdAtRemote.toISOString().slice(0, 16)} | paid=${r.paidAt?.toISOString().slice(0, 16) ?? "null"}`,
      );
    }
  }

  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
