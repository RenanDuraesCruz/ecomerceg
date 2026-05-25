import { NextResponse } from "next/server";

import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { exchangeCodeForToken } from "@/lib/mercadolivre";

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
    return backTo("/integracoes", { error: errorParam });
  }
  if (!code || !state) {
    return backTo("/integracoes", { error: "missing_code_or_state" });
  }

  const account = await prisma.integrationAccount.findFirst({
    where: {
      accountId,
      provider: "MERCADO_LIVRE",
      oauthState: state,
    },
  });
  if (!account || !account.oauthCodeVerifier) {
    return backTo("/integracoes", { error: "invalid_state" });
  }

  try {
    const token = await exchangeCodeForToken({
      code,
      codeVerifier: account.oauthCodeVerifier,
    });
    const externalId = String(token.user_id);

    // If this account already linked the same ML store before, merge into it
    // and remove the placeholder row created by /connect.
    const existing = await prisma.integrationAccount.findUnique({
      where: {
        accountId_provider_externalAccountId: {
          accountId,
          provider: "MERCADO_LIVRE",
          externalAccountId: externalId,
        },
      },
    });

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
          },
        }),
        prisma.integrationAccount.delete({ where: { id: account.id } }),
      ]);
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
        },
      });
    }

    return backTo("/integracoes", { connected: "1" });
  } catch (err) {
    await prisma.integrationAccount.update({
      where: { id: account.id },
      data: {
        status: "ERROR",
        lastSyncError: err instanceof Error ? err.message : "Unknown error",
      },
    });
    return backTo("/integracoes", { error: "token_exchange_failed" });
  }
}
