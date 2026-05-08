import { z } from "zod";

import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { syncAccount, type SyncResult } from "@/lib/sync/mercadolivre";
import { MlFetchError } from "@/lib/ml-fetch";
import {
  endOfLocalDayFromKey,
  shiftDaysKey,
  startOfLocalDayFromKey,
  toDateKey,
} from "@/lib/tz";

// Per-process lock so duplicate clicks/refreshes don't double-sync the same
// account. Survives only within a single Node process — fine for V1.
const inflight = new Map<string, Promise<SyncResult>>();

const schema = z.object({
  accountId: z.string().min(1),
  fromDate: z.string().optional(),
  toDate: z.string().optional(),
});

const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

function parseDateKey(value: string | undefined, fallbackKey: string, kind: "start" | "end"): Date {
  const key = value && DATE_KEY_RE.test(value) ? value : value ? toDateKey(new Date(value)) : fallbackKey;
  if (value && !DATE_KEY_RE.test(value) && Number.isNaN(new Date(value).getTime())) {
    throw new Error(`Data inválida: ${value}`);
  }
  return kind === "start" ? startOfLocalDayFromKey(key) : endOfLocalDayFromKey(key);
}

export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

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
    select: { id: true, userId: true, status: true, provider: true },
  });
  if (!account || account.userId !== session.user.id) {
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

  // Default de sync: 30 dias terminando ontem. Dia corrente fica de fora
  // porque ML ainda está retornando vendas em andamento e visits parciais.
  const todayKey = toDateKey(new Date());
  const defaultToKey = shiftDaysKey(todayKey, -1);
  const defaultFromKey = shiftDaysKey(todayKey, -30);
  let from: Date;
  let to: Date;
  try {
    to = parseDateKey(parsed.data.toDate, defaultToKey, "end");
    from = parseDateKey(parsed.data.fromDate, defaultFromKey, "start");
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : "Data inválida" },
      { status: 400 },
    );
  }

  const existing = inflight.get(account.id);
  if (existing) {
    try {
      const result = await existing;
      return Response.json({ ...result, deduped: true });
    } catch (err) {
      return errorResponse(err);
    }
  }

  const job = syncAccount(account.id, { from, to });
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
