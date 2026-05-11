import "dotenv/config";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaClient } from "../src/generated/prisma/client";

async function main() {
  const url = process.env.DATABASE_URL ?? "file:./dev.db";
  const prisma = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url }) });

  const rows = await prisma.order.findMany({
    where: { status: "partially_refunded" },
    orderBy: { paidAt: "desc" },
    select: {
      externalOrderId: true,
      status: true,
      totalAmount: true,
      paidAt: true,
      items: { select: { title: true, quantity: true, unitPrice: true, sku: true } },
    },
  });

  console.log(`partially_refunded: ${rows.length}`);
  let sum = 0;
  for (const r of rows) {
    sum += r.totalAmount;
    const dateStr = r.paidAt?.toISOString().slice(0, 10) ?? "—";
    const titleStr = r.items[0]?.title?.slice(0, 45) ?? "—";
    const itemSum = r.items.reduce((s, i) => s + i.unitPrice * i.quantity, 0);
    console.log(
      `${dateStr} | ${r.externalOrderId} | total R$ ${r.totalAmount.toFixed(2)} | items R$ ${itemSum.toFixed(2)} | ${r.items.length} item(s) | ${titleStr}`,
    );
  }
  console.log(`--- soma totalAmount: R$ ${sum.toFixed(2)}`);

  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
