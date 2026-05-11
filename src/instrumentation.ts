// Roda 1× no boot do servidor Next (server-only — middleware/edge não passa
// por aqui). Aqui registramos o cron diário de sync ML.
export async function register() {
  // Guard contra carregamento em edge runtime — node-cron e prisma são
  // Node-only.
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  const { startDailySyncScheduler } = await import("@/lib/sync/scheduler");
  startDailySyncScheduler();
}
