import cron from "node-cron";

import { prisma } from "@/lib/prisma";
import { syncAccount, type SyncOptions } from "@/lib/sync/mercadolivre";
import { syncAllTinyProducts } from "@/lib/tiny-sync";

// Guard contra duplo registro em hot-reload do dev — instrumentation.register
// pode rodar mais de uma vez no Turbopack quando o servidor reinicia parcial.
let started = false;
let mlTask: ReturnType<typeof cron.schedule> | null = null;
let mlWeeklyTask: ReturnType<typeof cron.schedule> | null = null;
let tinyTask: ReturnType<typeof cron.schedule> | null = null;
// Lock pra evitar overlap: se uma run de Tiny ainda não terminou quando o
// próximo tick dispara, pulamos esse tick (catálogos grandes podem demorar
// >15min e gerar pilha de runs paralelas).
let tinyRunning = false;
// Lock pro backfill semanal — se ele estourar e ainda estiver rodando
// quando o daily disparar, evita sobreposição cross-task.
let backfillRunning = false;

const DAILY_CRON = "0 6 * * *"; // 06:00 BRT, todo dia (ML incremental adaptativo)
const WEEKLY_BACKFILL_CRON = "0 5 * * 0"; // 05:00 BRT, todo domingo (ML backfill — rede de segurança)
const TINY_CRON = "*/15 * * * *"; // a cada 15 min (Tiny produtos)
const TIMEZONE = "America/Sao_Paulo";

export function startDailySyncScheduler(): void {
  if (started) return;
  started = true;

  mlTask = cron.schedule(DAILY_CRON, runAllSyncs, { timezone: TIMEZONE });
  mlWeeklyTask = cron.schedule(WEEKLY_BACKFILL_CRON, runAllBackfills, {
    timezone: TIMEZONE,
  });
  tinyTask = cron.schedule(TINY_CRON, runAllTinyProductSyncs, {
    timezone: TIMEZONE,
  });
  console.log(
    `[scheduler] ML daily=${DAILY_CRON} · ML weekly backfill=${WEEKLY_BACKFILL_CRON} · Tiny products=${TINY_CRON} · tz=${TIMEZONE}`,
  );
}

export function stopDailySyncScheduler(): void {
  if (mlTask) {
    mlTask.stop();
    mlTask = null;
  }
  if (mlWeeklyTask) {
    mlWeeklyTask.stop();
    mlWeeklyTask = null;
  }
  if (tinyTask) {
    tinyTask.stop();
    tinyTask = null;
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

// Força backfill (mode=backfill) em todas as contas ML conectadas. Roda 1×/sem
// como rede de segurança contra orders perdidas pelo sync incremental — se o
// servidor pular o slot do daily, perde-se orders que não recebem update
// posterior (date_last_updated.from > lastSyncAt-1h não as cobre). Backfill é
// idempotente e reconstroi DailyMetric da janela rolling inteira.
export async function runAllBackfills(): Promise<void> {
  if (backfillRunning) {
    console.log("[scheduler] backfill weekly: pulando — run anterior em andamento");
    return;
  }
  backfillRunning = true;
  const startedAt = Date.now();
  try {
    const accounts = await prisma.integrationAccount.findMany({
      where: { provider: "MERCADO_LIVRE", status: "CONNECTED" },
      select: { id: true, label: true },
    });
    console.log(`[scheduler] backfill weekly: ${accounts.length} contas`);

    for (const account of accounts) {
      const t0 = Date.now();
      try {
        const result = await syncAccount(account.id, { mode: "backfill" });
        console.log(
          `[scheduler] backfill ok · account=${account.id} (${account.label}) ` +
            `orders=${result.ordersSynced} days=${result.daysAggregated} ` +
            `hitCap=${result.hitOrdersCap} t=${Math.round((Date.now() - t0) / 1000)}s`,
        );
      } catch (err) {
        const message = err instanceof Error ? err.message : "unknown";
        console.error(
          `[scheduler] backfill erro · account=${account.id} (${account.label}): ${message}`,
        );
      }
    }
    console.log(
      `[scheduler] backfill weekly: terminou em ${Math.round((Date.now() - startedAt) / 1000)}s`,
    );
  } finally {
    backfillRunning = false;
  }
}

// Sync de produtos Tiny pra todas as contas conectadas. Roda a cada 15 min.
// Sequencial pra não bater no rate limit do app Tiny. Pula se ainda há run em
// andamento (catálogos grandes podem ultrapassar o intervalo).
export async function runAllTinyProductSyncs(): Promise<void> {
  if (tinyRunning) {
    console.log("[scheduler] tiny products: pulando — run anterior em andamento");
    return;
  }
  tinyRunning = true;
  const startedAt = Date.now();
  try {
    const accounts = await prisma.integrationAccount.findMany({
      where: { provider: "TINY_ERP", status: "CONNECTED" },
      select: {
        id: true,
        label: true,
        accessToken: true,
        refreshToken: true,
        tokenExpiresAt: true,
      },
    });
    if (accounts.length === 0) return;
    console.log(`[scheduler] tiny products: ${accounts.length} contas`);

    for (const account of accounts) {
      const t0 = Date.now();
      try {
        const r = await syncAllTinyProducts(account);
        console.log(
          `[scheduler] tiny ok · ${account.label} ups=${r.upserted} del=${r.deleted} total=${r.total} t=${Math.round((Date.now() - t0) / 1000)}s`,
        );
      } catch (err) {
        const message = err instanceof Error ? err.message : "unknown";
        console.error(`[scheduler] tiny erro · ${account.label}: ${message}`);
      }
    }
    console.log(
      `[scheduler] tiny products: terminou em ${Math.round((Date.now() - startedAt) / 1000)}s`,
    );
  } finally {
    tinyRunning = false;
  }
}
