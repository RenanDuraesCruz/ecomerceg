import "dotenv/config";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaClient } from "../src/generated/prisma/client";

// Uso: npx tsx scripts/backfill-all-ml.ts [--skip=id1,id2]
// Roda backfill sequencial em todas as contas ML CONNECTED, exceto IDs em --skip.
// Mesmo padrão usado pelo cron weekly em scheduler.ts (runAllBackfills).

async function main() {
  const skipArg = process.argv.find((a) => a.startsWith("--skip="));
  const skipIds = new Set(
    skipArg ? skipArg.slice("--skip=".length).split(",").filter(Boolean) : [],
  );

  const url = process.env.DATABASE_URL ?? "file:./dev.db";
  const prisma = new PrismaClient({
    adapter: new PrismaBetterSqlite3({ url }),
  });

  const accounts = await prisma.integrationAccount.findMany({
    where: { provider: "MERCADO_LIVRE", status: "CONNECTED" },
    select: { id: true, label: true },
    orderBy: { createdAt: "asc" },
  });
  await prisma.$disconnect();

  const targets = accounts.filter((a) => !skipIds.has(a.id));
  console.log(`Total CONNECTED: ${accounts.length}. Skip: ${skipIds.size}. Run: ${targets.length}.`);
  if (skipIds.size > 0) console.log(`Skipping: ${[...skipIds].join(", ")}`);

  const { syncAccount } = await import("../src/lib/sync/mercadolivre");

  const startedAt = Date.now();
  let okCount = 0;
  let errCount = 0;

  for (const account of targets) {
    const t0 = Date.now();
    console.log(`\n→ ${account.label} (${account.id})`);
    try {
      const result = await syncAccount(account.id, { mode: "backfill" });
      okCount++;
      console.log(
        `  ok · orders=${result.ordersSynced} days=${result.daysAggregated} ` +
          `hitCap=${result.hitOrdersCap} t=${Math.round((Date.now() - t0) / 1000)}s`,
      );
    } catch (err) {
      errCount++;
      console.error(`  ERRO: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  console.log(
    `\nDone: ok=${okCount} err=${errCount} total=${Math.round((Date.now() - startedAt) / 1000)}s`,
  );
}

main().catch((err) => {
  console.error("backfill-all FAILED:", err);
  process.exit(1);
});
