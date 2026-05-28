import { z } from "zod";

import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { requireSessionWith } from "@/lib/account-scope";
import { buildAuthorizeUrl, generateState } from "@/lib/shopee";

const schema = z.object({
  label: z.string().min(1).max(120),
});

const STATE_COOKIE = "shopee_oauth_state";
const STATE_COOKIE_PATH = "/api/integrations/shopee/callback";
const STATE_COOKIE_MAX_AGE = 600;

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

  const state = generateState();

  // Build authorize URL first so a missing env var doesn't leave an orphan row.
  let authorizeUrl: string;
  try {
    authorizeUrl = buildAuthorizeUrl({ state });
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
      provider: "SHOPEE",
      status: "AWAITING_CONFIG",
      label: parsed.data.label,
      externalAccountId: `pending:${state}`,
      oauthState: state,
    },
  });

  // Shopee não propaga state nativo na URL de callback — guardamos em cookie
  // httpOnly escopado ao path do callback. SameSite=Lax permite o cookie em
  // navegação top-level GET cross-site (de partner.shopeemobile.com pra cá).
  const cookie = [
    `${STATE_COOKIE}=${state}`,
    "HttpOnly",
    "Secure",
    "SameSite=Lax",
    `Path=${STATE_COOKIE_PATH}`,
    `Max-Age=${STATE_COOKIE_MAX_AGE}`,
  ].join("; ");

  return Response.json(
    { authorizeUrl },
    {
      headers: {
        "Set-Cookie": cookie,
      },
    },
  );
}
