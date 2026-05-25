import { z } from "zod";

import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { requireSessionWith } from "@/lib/account-scope";
import {
  buildAuthorizeUrl,
  generatePkcePair,
  generateState,
} from "@/lib/tiny";

const schema = z.object({
  label: z.string().min(1).max(120),
});

export async function POST(request: Request) {
  const session = await auth();
  const guard = await requireSessionWith(session, "conectar_integracao");
  if (!guard.ok) return guard.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "JSON inválido" }, { status: 400 });
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: "Rótulo inválido" }, { status: 400 });
  }

  // Tiny ERP é single-account (MULTI_ACCOUNT_PROVIDERS exclui ele). Bloqueia
  // segunda conexão pra evitar ambiguidade no resto do sistema.
  const existing = await prisma.integrationAccount.findFirst({
    where: {
      accountId: guard.accountId,
      provider: "TINY_ERP",
      status: { in: ["CONNECTED", "AWAITING_CONFIG"] },
    },
    select: { id: true, status: true },
  });
  if (existing) {
    return Response.json(
      {
        error:
          existing.status === "CONNECTED"
            ? "Tiny já conectado. Desconecte antes de reconectar."
            : "Já existe uma conexão Tiny em andamento. Conclua ou desconecte antes.",
      },
      { status: 409 },
    );
  }

  const { verifier, challenge } = generatePkcePair();
  const state = generateState();

  let authorizeUrl: string;
  try {
    authorizeUrl = buildAuthorizeUrl({ state, codeChallenge: challenge });
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : "Erro ao montar URL" },
      { status: 500 },
    );
  }

  await prisma.integrationAccount.create({
    data: {
      userId: guard.userId,
      accountId: guard.accountId,
      provider: "TINY_ERP",
      status: "AWAITING_CONFIG",
      label: parsed.data.label,
      externalAccountId: `pending:${state}`,
      oauthState: state,
      oauthCodeVerifier: verifier,
    },
  });

  return Response.json({ authorizeUrl });
}
