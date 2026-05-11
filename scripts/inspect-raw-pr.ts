import "dotenv/config";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaClient } from "../src/generated/prisma/client";

async function main() {
  const url = process.env.DATABASE_URL ?? "file:./dev.db";
  const prisma = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url }) });

  const order = await prisma.order.findFirst({
    where: { status: "partially_refunded" },
    select: { externalOrderId: true, status: true, totalAmount: true, rawJson: true },
  });
  if (!order) {
    console.log("No partially_refunded order found");
    await prisma.$disconnect();
    return;
  }
  console.log(`Order ${order.externalOrderId} (${order.status}) total=${order.totalAmount}`);
  if (order.rawJson) {
    const raw = JSON.parse(order.rawJson);
    // Print all top-level keys to find refund-related fields
    console.log("Top-level keys:", Object.keys(raw));
    // Look for refund/payments/cancelations
    const interesting: Record<string, unknown> = {};
    for (const k of ["payments", "feedback", "cancel_detail", "tags", "buyer", "shipping"]) {
      if (k in raw) interesting[k] = raw[k];
    }
    console.log(JSON.stringify(interesting, null, 2));
  }

  // Also inspect a "cancelled" to see how much refund info is there
  const cancelled = await prisma.order.findFirst({
    where: { status: "cancelled" },
    select: { externalOrderId: true, status: true, totalAmount: true, rawJson: true },
  });
  if (cancelled) {
    console.log(`\n--- Cancelled sample: ${cancelled.externalOrderId} total=${cancelled.totalAmount}`);
    if (cancelled.rawJson) {
      const raw = JSON.parse(cancelled.rawJson);
      console.log("Top-level keys:", Object.keys(raw));
      const interesting: Record<string, unknown> = {};
      for (const k of ["payments", "feedback", "cancel_detail", "tags"]) {
        if (k in raw) interesting[k] = raw[k];
      }
      console.log(JSON.stringify(interesting, null, 2));
    }
  }

  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
