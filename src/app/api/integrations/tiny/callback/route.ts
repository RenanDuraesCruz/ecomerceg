import { randomBytes } from "crypto";

import { NextResponse } from "next/server";

import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { decodeJwtSub, exchangeCodeForToken } from "@/lib/tiny";
import { syncAllTinyProducts } from "@/lib/tiny-sync";

function generateWebhookToken(): string {
  return randomBytes(32).toString("base64url");
}

function backTo(path: string, params: Record<string, string>) {
  const base = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  const url = new URL(path, base);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  return NextResponse.redirect(url);
}

export async function GET(request: Request) {
  const session = await auth();
  if (!session?.user || !session.user.accountId) {
    return backTo("/login", { error: "unauthorized" });
  }
  const accountId = session.user.accountId;

  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const errorParam = url.searchParams.get("error");

  if (errorParam) {
    return backTo("/integracoes", { error: `tiny_${errorParam}` });
  }
  if (!code || !state) {
    return backTo("/integracoes", { error: "tiny_missing_code_or_state" });
  }

  const account = await prisma.integrationAccount.findFirst({
    where: {
      accountId,
      provider: "TINY_ERP",
      oauthState: state,
    },
  });
  if (!account || !account.oauthCodeVerifier) {
    return backTo("/integracoes", { error: "tiny_invalid_state" });
  }

  try {
    const token = await exchangeCodeForToken({
      code,
      codeVerifier: account.oauthCodeVerifier,
    });
    // Keycloak retorna o id da conta Tiny no `sub` do id_token. Fallback: usa
    // o próprio state como id efêmero (raro — só acontece se o scope `openid`
    // for retirado do app).
    const externalId = decodeJwtSub(token.id_token) ?? `state:${state}`;

    const existing = await prisma.integrationAccount.findUnique({
      where: {
        accountId_provider_externalAccountId: {
          accountId,
          provider: "TINY_ERP",
          externalAccountId: externalId,
        },
      },
    });

    let connectedAccountId: string;
    if (existing && existing.id !== account.id) {
      await prisma.$transaction([
        prisma.integrationAccount.update({
          where: { id: existing.id },
          data: {
            label: account.label,
            status: "CONNECTED",
            accessToken: token.access_token,
            refreshToken: token.refresh_token,
            tokenExpiresAt: new Date(Date.now() + token.expires_in * 1000),
            scope: token.scope,
            oauthState: null,
            oauthCodeVerifier: null,
            lastSyncError: null,
            // Preserva webhookToken se já existia (não regenera em reconexão).
            webhookToken: existing.webhookToken ?? generateWebhookToken(),
          },
        }),
        prisma.integrationAccount.delete({ where: { id: account.id } }),
      ]);
      connectedAccountId = existing.id;
    } else {
      await prisma.integrationAccount.update({
        where: { id: account.id },
        data: {
          status: "CONNECTED",
          externalAccountId: externalId,
          accessToken: token.access_token,
          refreshToken: token.refresh_token,
          tokenExpiresAt: new Date(Date.now() + token.expires_in * 1000),
          scope: token.scope,
          oauthState: null,
          oauthCodeVerifier: null,
          lastSyncError: null,
          webhookToken: generateWebhookToken(),
        },
      });
      connectedAccountId = account.id;
    }

    // Fire-and-forget do backfill. Não bloqueia o redirect — o usuário vê
    // "Conectado!" no toast e o card em /integracoes mostra "Sincronizando…".
    // Em prod serverless, isso pode ser cortado; em dev Node + Turbopack roda.
    void prisma.integrationAccount
      .findUnique({ where: { id: connectedAccountId } })
      .then((freshAccount) => {
        if (!freshAccount) return;
        return syncAllTinyProducts(freshAccount).catch((err) => {
          console.error("[tiny callback backfill]", err);
        });
      });

    return backTo("/integracoes", { connected: "1" });
  } catch (err) {
    await prisma.integrationAccount.update({
      where: { id: account.id },
      data: {
        status: "ERROR",
        lastSyncError: err instanceof Error ? err.message : "Unknown error",
      },
    });
    return backTo("/integracoes", { error: "tiny_token_exchange_failed" });
  }
}
