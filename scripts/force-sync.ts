import "dotenv/config";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaClient } from "../src/generated/prisma/client";

// Uso: npx tsx scripts/force-sync.ts [accountId] [mode=backfill|incremental]
// Defaults: primeira conta CONNECTED, mode=backfill.
//
// Bypassa o dev server (Turbopack pode segurar bundle stale do Prisma client).
// Importa direto a fn syncAccount, que carrega o client gerado mais recente.

async function main() {
  const url = process.env.DATABASE_URL ?? "file:./dev.db";
  const adapter = new PrismaBetterSqlite3({ url });
  const prisma = new PrismaClient({ adapter });

  const [accountIdArg, modeArg] = process.argv.slice(2);
  const mode = modeArg === "incremental" ? "incremental" : "backfill";

  const account = await prisma.integrationAccount.findFirst({
    where: accountIdArg ? { id: accountIdArg } : { status: "CONNECTED", provider: "MERCADO_LIVRE" },
    select: { id: true, label: true, lastSyncAt: true },
  });
  if (!account) {
    console.error("Conta não encontrada.");
    process.exit(1);
  }

  console.log(`Account: ${account.label} (${account.id})`);
  console.log(`Mode:    ${mode}`);
  if (mode === "incremental") {
    console.log(`Since:   ${account.lastSyncAt?.toISOString() ?? "epoch (sem lastSyncAt)"}`);
  }
  await prisma.$disconnect();

  // Import APÓS o disconnect, pra evitar duas conexões competindo.
  const { syncAccount } = await import("../src/lib/sync/mercadolivre");

  console.log("Running sync…");
  const result = await syncAccount(account.id, mode === "backfill"
    ? { mode: "backfill" }
    : { mode: "incremental", sinceUpdatedAt: account.lastSyncAt ?? new Date(0) });
  console.log("Sync result:", JSON.stringify(result, null, 2));
}

main().catch((err) => {
  console.error("Sync FAILED:", err);
  process.exit(1);
});
