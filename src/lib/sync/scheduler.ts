import cron from "node-cron";

import { prisma } from "@/lib/prisma";
import { syncAccount, type SyncOptions } from "@/lib/sync/mercadolivre";

// Guard contra duplo registro em hot-reload do dev — instrumentation.register
// pode rodar mais de uma vez no Turbopack quando o servidor reinicia parcial.
let started = false;
let scheduledTask: ReturnType<typeof cron.schedule> | null = null;

const DAILY_CRON = "0 6 * * *"; // 06:00 BRT, todo dia
const TIMEZONE = "America/Sao_Paulo";

export function startDailySyncScheduler(): void {
  if (started) return;
  started = true;

  scheduledTask = cron.schedule(DAILY_CRON, runAllSyncs, { timezone: TIMEZONE });
  console.log(
    `[scheduler] daily sync registrado · cron=${DAILY_CRON} tz=${TIMEZONE}`,
  );
}

export function stopDailySyncScheduler(): void {
  if (scheduledTask) {
    scheduledTask.stop();
    scheduledTask = null;
  }
  started = false;
}

export async function runAllSyncs(): Promise<void> {
  const startedAt = Date.now();
  console.log("[scheduler] runAllSyncs: começando");

  const accounts = await prisma.integrationAccount.findMany({
    where: {
      provider: "MERCADO_LIVRE",
      status: "CONNECTED",
    },
    select: { id: true, label: true, lastSyncAt: true },
  });

  console.log(`[scheduler] ${accounts.length} contas conectadas`);

  // Sequencial cross-account — evita estourar rate limit do app ML quando
  // múltiplas contas pertencem ao mesmo developer credential.
  for (const account of accounts) {
    const opts: SyncOptions = account.lastSyncAt
      ? { mode: "incremental", sinceUpdatedAt: account.lastSyncAt }
      : { mode: "backfill" };
    const t0 = Date.now();
    try {
      const result = await syncAccount(account.id, opts);
      console.log(
        `[scheduler] ok · account=${account.id} (${account.label}) ` +
          `mode=${result.mode} orders=${result.ordersSynced} days=${result.daysAggregated} ` +
          `hitCap=${result.hitOrdersCap} t=${Math.round((Date.now() - t0) / 1000)}s`,
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : "unknown";
      console.error(
        `[scheduler] erro · account=${account.id} (${account.label}): ${message}`,
      );
    }
  }

  console.log(
    `[scheduler] runAllSyncs: terminou em ${Math.round((Date.now() - startedAt) / 1000)}s`,
  );
}
