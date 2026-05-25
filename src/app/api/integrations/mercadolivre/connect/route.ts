import { z } from "zod";

import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { requireSessionWith } from "@/lib/account-scope";
import {
  buildAuthorizeUrl,
  generatePkcePair,
  generateState,
} from "@/lib/mercadolivre";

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

  const { verifier, challenge } = generatePkcePair();
  const state = generateState();

  // Build the authorize URL first so a missing env var doesn't leave an
  // orphan AWAITING_CONFIG row in the DB.
  let authorizeUrl: string;
  try {
    authorizeUrl = buildAuthorizeUrl({ state, codeChallenge: challenge });
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : "Erro ao montar URL" },
      { status: 500 },
    );
  }

  // Pre-create an account row so the callback can find it by `oauthState`.
  // externalAccountId is set after token exchange; use a placeholder that
  // can't collide com o unique index.
  await prisma.integrationAccount.create({
    data: {
      userId: guard.userId,
      accountId: guard.accountId,
      provider: "MERCADO_LIVRE",
      status: "AWAITING_CONFIG",
      label: parsed.data.label,
      externalAccountId: `pending:${state}`,
      oauthState: state,
      oauthCodeVerifier: verifier,
    },
  });

  return Response.json({ authorizeUrl });
}
