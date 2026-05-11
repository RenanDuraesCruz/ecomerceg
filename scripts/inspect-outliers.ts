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
    select: {
      externalOrderId: true,
      status: true,
      totalAmount: true,
      paidAt: true,
      createdAtRemote: true,
      rawJson: true,
    },
  });

  console.log(`Total orders Feb 1 - May 10: ${orders.length}\n`);

  // 1. R$ 0
  const zero = orders.filter((o) => o.totalAmount === 0);
  console.log(`R$ 0 totalAmount: ${zero.length}`);

  // 2. Tags raras
  const rareTags = ["fraud_risk_detected", "change", "no_add_tag_change", "bundle", "test_order"];
  for (const t of rareTags) {
    const matching = orders.filter((o) => {
      if (!o.rawJson) return false;
      try {
        const r = JSON.parse(o.rawJson);
        return Array.isArray(r.tags) && r.tags.includes(t);
      } catch {
        return false;
      }
    });
    console.log(`Tag "${t}": ${matching.length}`);
    if (matching.length > 0 && matching.length <= 10) {
      for (const m of matching) {
        console.log(`  ${m.externalOrderId} | ${m.status} | R$ ${m.totalAmount.toFixed(2)} | ${m.paidAt?.toISOString().slice(0, 16)}`);
      }
    }
  }

  // 3. Cancel detail group=seller (canceladas pelo próprio seller)
  let cancelByGroupBuyer = 0;
  let cancelByGroupSeller = 0;
  let cancelByGroupMl = 0;
  let cancelByGroupOther = 0;
  const cancelGroups = new Map<string, number>();
  for (const o of orders) {
    if (o.status !== "cancelled" || !o.rawJson) continue;
    try {
      const r = JSON.parse(o.rawJson);
      const grp = r.cancel_detail?.group ?? "—";
      cancelGroups.set(grp, (cancelGroups.get(grp) ?? 0) + 1);
      if (grp === "buyer") cancelByGroupBuyer += 1;
      else if (grp === "seller") cancelByGroupSeller += 1;
      else if (grp === "mercadolivre" || grp === "ml") cancelByGroupMl += 1;
      else cancelByGroupOther += 1;
    } catch {}
  }
  console.log("\nCancel detail group:");
  for (const [g, n] of cancelGroups) {
    console.log(`  ${g.padEnd(20)} ${n}`);
  }

  // 4. R$ por cancel group
  console.log("\nR$ totalAmount por cancel group:");
  for (const [g] of cancelGroups) {
    let sum = 0;
    for (const o of orders) {
      if (o.status !== "cancelled" || !o.rawJson) continue;
      try {
        const r = JSON.parse(o.rawJson);
        if ((r.cancel_detail?.group ?? "—") === g) sum += o.totalAmount;
      } catch {}
    }
    console.log(`  ${g.padEnd(20)} R$ ${sum.toFixed(2)}`);
  }

  // 5. Mediações
  let withMediations = 0;
  for (const o of orders) {
    if (!o.rawJson) continue;
    try {
      const r = JSON.parse(o.rawJson);
      if (Array.isArray(r.mediations) && r.mediations.length > 0) withMediations += 1;
    } catch {}
  }
  console.log(`\nOrders com mediations > 0: ${withMediations}`);

  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
