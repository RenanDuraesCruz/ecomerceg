import { z } from "zod";

import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { requireSessionWith } from "@/lib/account-scope";
import { syncAllTinyProducts } from "@/lib/tiny-sync";

// Lock em memória pra deduplicar cliques múltiplos no mesmo processo Node.
// Mapa accountId → Promise em curso. Quando termina, libera.
const inFlight = new Map<string, Promise<unknown>>();

const schema = z.object({
  accountId: z.string().min(1),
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
    select: {
      id: true,
      accountId: true,
      userId: true,
      provider: true,
      status: true,
      accessToken: true,
      refreshToken: true,
      tokenExpiresAt: true,
    },
  });
  if (
    !account ||
    account.accountId !== guard.accountId ||
    account.provider !== "TINY_ERP"
  ) {
    return Response.json({ error: "Conta não encontrada." }, { status: 404 });
  }
  if (account.status !== "CONNECTED") {
    return Response.json(
      { error: "Conta Tiny não está conectada." },
      { status: 400 },
    );
  }

  const existing = inFlight.get(account.id);
  if (existing) {
    return Response.json(
      { error: "Sync já está em andamento.", deduped: true },
      { status: 409 },
    );
  }

  const promise = syncAllTinyProducts(account)
    .finally(() => inFlight.delete(account.id));
  inFlight.set(account.id, promise);

  try {
    const result = await promise;
    return Response.json(result);
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : "Erro inesperado" },
      { status: 500 },
    );
  }
}
