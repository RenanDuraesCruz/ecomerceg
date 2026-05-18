import cron from "node-cron";

import { prisma } from "@/lib/prisma";
import { syncAccount, type SyncOptions } from "@/lib/sync/mercadolivre";
import { syncAllTinyProducts } from "@/lib/tiny-sync";

// Guard contra duplo registro em hot-reload do dev — instrumentation.register
// pode rodar mais de uma vez no Turbopack quando o servidor reinicia parcial.
let started = false;
let mlTask: ReturnType<typeof cron.schedule> | null = null;
let tinyTask: ReturnType<typeof cron.schedule> | null = null;
// Lock pra evitar overlap: se uma run de Tiny ainda não terminou quando o
// próximo tick dispara, pulamos esse tick (catálogos grandes podem demorar
// >15min e gerar pilha de runs paralelas).
let tinyRunning = false;

const DAILY_CRON = "0 6 * * *"; // 06:00 BRT, todo dia (ML)
const TINY_CRON = "*/15 * * * *"; // a cada 15 min (Tiny produtos)
const TIMEZONE = "America/Sao_Paulo";

export function startDailySyncScheduler(): void {
  if (started) return;
  started = true;

  mlTask = cron.schedule(DAILY_CRON, runAllSyncs, { timezone: TIMEZONE });
  tinyTask = cron.schedule(TINY_CRON, runAllTinyProductSyncs, {
    timezone: TIMEZONE,
  });
  console.log(
    `[scheduler] ML daily=${DAILY_CRON} · Tiny products=${TINY_CRON} · tz=${TIMEZONE}`,
  );
}

export function stopDailySyncScheduler(): void {
  if (mlTask) {
    mlTask.stop();
    mlTask = null;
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
