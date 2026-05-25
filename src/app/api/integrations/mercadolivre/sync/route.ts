import { z } from "zod";

import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { requireSessionWith } from "@/lib/account-scope";
import {
  syncAccount,
  type SyncOptions,
  type SyncResult,
} from "@/lib/sync/mercadolivre";
import { MlFetchError } from "@/lib/ml-fetch";

// Per-process lock so duplicate clicks/refreshes don't double-sync the same
// account. Survives only within a single Node process — fine for V1.
const inflight = new Map<string, Promise<SyncResult>>();

const schema = z.object({
  accountId: z.string().min(1),
  // Override opcional do mode adaptativo. Use "backfill" pra forçar reprocesso
  // total da janela rolling de 4 meses (lento mas corrige drift).
  mode: z.enum(["backfill", "incremental"]).optional(),
});

export async function POST(request: Request) {
  const session = await auth();
  const guard = await requireSessionWith(session, "sincronizar");
  if (!guard.ok) return guard.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "JSON inválido" }, { status: 400 });
  }

  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: "Parâmetros inválidos" }, { status: 400 });
  }

  const account = await prisma.integrationAccount.findUnique({
    where: { id: parsed.data.accountId },
    select: { id: true, accountId: true, status: true, provider: true, lastSyncAt: true },
  });
  if (!account || account.accountId !== guard.accountId) {
    return Response.json({ error: "Conta não encontrada." }, { status: 404 });
  }
  if (account.provider !== "MERCADO_LIVRE") {
    return Response.json(
      { error: "Sync só está implementado para Mercado Livre." },
      { status: 400 },
    );
  }
  if (account.status !== "CONNECTED") {
    return Response.json(
      { error: "Conta não está conectada. Refaça o OAuth." },
      { status: 409 },
    );
  }

  // Mode resolution: explicit override > adaptivo (incremental se já tem
  // lastSyncAt, backfill na 1ª sincronização).
  const resolvedMode: SyncOptions["mode"] =
    parsed.data.mode ?? (account.lastSyncAt ? "incremental" : "backfill");

  const opts: SyncOptions =
    resolvedMode === "backfill"
      ? { mode: "backfill" }
      : {
          mode: "incremental",
          // lastSyncAt está garantidamente set quando resolvedMode é "incremental"
          // pela linha acima (a menos que mode tenha vindo override). Pra robustez,
          // fallback pra epoch — vai pegar tudo, equivalente a backfill via filtro.
          sinceUpdatedAt: account.lastSyncAt ?? new Date(0),
        };

  const existing = inflight.get(account.id);
  if (existing) {
    try {
      const result = await existing;
      return Response.json({ ...result, deduped: true });
    } catch (err) {
      return errorResponse(err);
    }
  }

  const job = syncAccount(account.id, opts);
  inflight.set(account.id, job);
  try {
    const result = await job;
    return Response.json(result);
  } catch (err) {
    return errorResponse(err);
  } finally {
    inflight.delete(account.id);
  }
}

function errorResponse(err: unknown): Response {
  if (err instanceof MlFetchError) {
    return Response.json(
      { error: err.message, status: err.status },
      { status: err.status === 401 ? 401 : 502 },
    );
  }
  return Response.json(
    { error: err instanceof Error ? err.message : "Erro desconhecido" },
    { status: 500 },
  );
}
