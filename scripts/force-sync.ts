import "dotenv/config";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaClient } from "../src/generated/prisma/client";
import { shiftDaysKey, startOfLocalDayFromKey, endOfLocalDayFromKey, toDateKey } from "../src/lib/tz";

// Uso: npx tsx scripts/force-sync.ts [accountId] [fromKey] [toKey]
// Defaults: primeira conta CONNECTED, 30d terminando ontem.
//
// Bypassa o dev server (Turbopack pode segurar bundle stale do Prisma client).
// Importa direto a fn syncAccount, que carrega o client gerado mais recente.

async function main() {
  const url = process.env.DATABASE_URL ?? "file:./dev.db";
  const adapter = new PrismaBetterSqlite3({ url });
  const prisma = new PrismaClient({ adapter });

  const [accountIdArg, fromKeyArg, toKeyArg] = process.argv.slice(2);

  const account = await prisma.integrationAccount.findFirst({
    where: accountIdArg ? { id: accountIdArg } : { status: "CONNECTED", provider: "MERCADO_LIVRE" },
    select: { id: true, label: true },
  });
  if (!account) {
    console.error("Conta não encontrada.");
    process.exit(1);
  }

  const todayKey = toDateKey(new Date());
  const fromKey = fromKeyArg ?? shiftDaysKey(todayKey, -30);
  const toKey = toKeyArg ?? shiftDaysKey(todayKey, -1);
  const from = startOfLocalDayFromKey(fromKey);
  const to = endOfLocalDayFromKey(toKey);

  console.log(`Account: ${account.label} (${account.id})`);
  console.log(`Window:  ${fromKey} → ${toKey}`);
  console.log("Disconnecting reader, importing syncAccount…");
  await prisma.$disconnect();

  // Import APÓS o disconnect, pra evitar duas conexões competindo.
  const { syncAccount } = await import("../src/lib/sync/mercadolivre");

  console.log("Running sync…");
  const result = await syncAccount(account.id, { from, to });
  console.log("Sync result:", JSON.stringify(result, null, 2));
}

main().catch((err) => {
  console.error("Sync FAILED:", err);
  process.exit(1);
});
