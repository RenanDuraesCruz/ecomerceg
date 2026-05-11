import "dotenv/config";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaClient } from "../src/generated/prisma/client";
import { startOfLocalDayFromKey, endOfLocalDayFromKey } from "../src/lib/tz";

async function main() {
  const url = process.env.DATABASE_URL ?? "file:./dev.db";
  const prisma = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url }) });

  const from = startOfLocalDayFromKey("2026-02-01");
  const to = endOfLocalDayFromKey("2026-05-10");

  const orders = await prisma.order.findMany({
    where: { paidAt: { gte: from, lte: to } },
    select: { externalOrderId: true, status: true, totalAmount: true, rawJson: true },
  });

  console.log(`Total Feb 1 - May 10: ${orders.length}`);

  const tagCounts = new Map<string, number>();
  const statusXTag = new Map<string, Map<string, number>>();
  let notPaidCount = 0;
  let notPaidSum = 0;
  const notPaidByStatus = new Map<string, { count: number; sum: number }>();

  for (const o of orders) {
    if (!o.rawJson) continue;
    let raw;
    try {
      raw = JSON.parse(o.rawJson);
    } catch {
      continue;
    }
    const tags: string[] = Array.isArray(raw.tags) ? raw.tags : [];
    for (const t of tags) {
      tagCounts.set(t, (tagCounts.get(t) ?? 0) + 1);
      const inner = statusXTag.get(t) ?? new Map<string, number>();
      inner.set(o.status, (inner.get(o.status) ?? 0) + 1);
      statusXTag.set(t, inner);
    }
    if (tags.includes("not_paid")) {
      notPaidCount += 1;
      notPaidSum += o.totalAmount;
      const cur = notPaidByStatus.get(o.status) ?? { count: 0, sum: 0 };
      cur.count += 1;
      cur.sum += o.totalAmount;
      notPaidByStatus.set(o.status, cur);
    }
  }

  console.log("\nTag counts (top 20):");
  const sortedTags = Array.from(tagCounts.entries()).sort((a, b) => b[1] - a[1]).slice(0, 20);
  for (const [t, n] of sortedTags) {
    console.log(`  ${t.padEnd(28)} ${n}`);
  }

  console.log(`\norders com tag "not_paid": ${notPaidCount}, soma totalAmount R$ ${notPaidSum.toFixed(2)}`);
  console.log("Por status:");
  for (const [status, agg] of notPaidByStatus) {
    console.log(`  ${status.padEnd(22)} count=${agg.count}  R$ ${agg.sum.toFixed(2)}`);
  }

  console.log(`\nSe ML excluir orders com tag "not_paid":`);
  console.log(`  Quantidade de vendas = ${orders.length - notPaidCount} (esperado 7727)`);
  console.log(
    `  Cancelados R$ = ${(orders
      .filter((o) => o.status === "cancelled")
      .reduce((s, o) => s + o.totalAmount, 0) -
      (notPaidByStatus.get("cancelled")?.sum ?? 0))
      .toFixed(2)} (esperado R$ 24343,00)`,
  );

  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
