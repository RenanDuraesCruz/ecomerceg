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

  let cancelledTotal = 0;
  let cancelledRefunded = 0;
  let cancelledCount = 0;
  let prTotal = 0;
  let prRefunded = 0;
  let prCount = 0;
  let prNetReceived = 0; // total - refund (o que seller realmente recebeu)
  let paidRefunded = 0; // paid status com algum refund?
  let paidWithRefundCount = 0;

  for (const o of orders) {
    if (!o.rawJson) continue;
    let raw;
    try {
      raw = JSON.parse(o.rawJson);
    } catch {
      continue;
    }
    const payments = Array.isArray(raw.payments) ? raw.payments : [];
    const refundSum = payments.reduce(
      (s: number, p: { transaction_amount_refunded?: number }) =>
        s + (p.transaction_amount_refunded ?? 0),
      0,
    );

    if (o.status === "cancelled") {
      cancelledTotal += o.totalAmount;
      cancelledRefunded += refundSum;
      cancelledCount += 1;
    } else if (o.status === "partially_refunded") {
      prTotal += o.totalAmount;
      prRefunded += refundSum;
      prCount += 1;
      prNetReceived += o.totalAmount - refundSum;
    } else if (o.status === "paid" && refundSum > 0) {
      paidRefunded += refundSum;
      paidWithRefundCount += 1;
    }
  }

  console.log("Cancelled:");
  console.log(`  count = ${cancelledCount}`);
  console.log(`  totalAmount   sum = R$ ${cancelledTotal.toFixed(2)}`);
  console.log(`  refunded      sum = R$ ${cancelledRefunded.toFixed(2)}`);
  console.log(`  diff (não devolvido) = R$ ${(cancelledTotal - cancelledRefunded).toFixed(2)}`);
  console.log("\nPartially_refunded:");
  console.log(`  count = ${prCount}`);
  console.log(`  totalAmount   sum = R$ ${prTotal.toFixed(2)}`);
  console.log(`  refunded      sum = R$ ${prRefunded.toFixed(2)}`);
  console.log(`  net (seller manteve) = R$ ${prNetReceived.toFixed(2)}`);
  console.log("\nPaid com refund (parcial mas status ainda paid):");
  console.log(`  count = ${paidWithRefundCount}, refunded sum = R$ ${paidRefunded.toFixed(2)}`);

  console.log("\n--- Possíveis cálculos pra R$ 24.343 (ML) ---");
  console.log(`  cancelledRefunded + prRefunded             = R$ ${(cancelledRefunded + prRefunded).toFixed(2)}`);
  console.log(`  cancelledTotal - prNetReceived             = R$ ${(cancelledTotal - prNetReceived).toFixed(2)}`);
  console.log(`  cancelledRefunded                           = R$ ${cancelledRefunded.toFixed(2)}`);
  console.log(`  cancelledRefunded + prRefunded + paidRefunded = R$ ${(cancelledRefunded + prRefunded + paidRefunded).toFixed(2)}`);

  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
