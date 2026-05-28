import { NextResponse } from "next/server";

import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { exchangeCodeForToken } from "@/lib/shopee";

const STATE_COOKIE = "shopee_oauth_state";
const STATE_COOKIE_PATH = "/api/integrations/shopee/callback";
const TOKEN_DEFAULT_EXPIRE_SECONDS = 14400; // 4h, fallback se expire_in vier ausente

function backTo(path: string, params: Record<string, string>) {
  const base = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  const url = new URL(path, base);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  return NextResponse.redirect(url);
}

function withClearCookie(res: NextResponse) {
  res.headers.append(
    "Set-Cookie",
    `${STATE_COOKIE}=; HttpOnly; Secure; SameSite=Lax; Path=${STATE_COOKIE_PATH}; Max-Age=0`,
  );
  return res;
}

function readStateCookie(request: Request): string | null {
  const cookieHeader = request.headers.get("cookie") ?? "";
  for (const part of cookieHeader.split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === STATE_COOKIE) return rest.join("=") || null;
  }
  return null;
}

export async function GET(request: Request) {
  const session = await auth();
  if (!session?.user || !session.user.accountId) {
    return withClearCookie(backTo("/login", { error: "unauthorized" }));
  }
  const accountId = session.user.accountId;

  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const shopId = url.searchParams.get("shop_id");
  const mainAccountId = url.searchParams.get("main_account_id");

  // ISV / Platform flow não suportado nesta entrega.
  if (mainAccountId && !shopId) {
    return withClearCookie(
      backTo("/integracoes", { error: "shopee_main_account_unsupported" }),
    );
  }

  const state = readStateCookie(request);
  if (!state) {
    return withClearCookie(
      backTo("/integracoes", { error: "shopee_state_missing" }),
    );
  }

  if (!code || !shopId) {
    return withClearCookie(
      backTo("/integracoes", { error: "shopee_missing_code_or_shop" }),
    );
  }

  const account = await prisma.integrationAccount.findFirst({
    where: {
      accountId,
      provider: "SHOPEE",
      oauthState: state,
    },
  });
  if (!account) {
    return withClearCookie(
      backTo("/integracoes", { error: "shopee_invalid_state" }),
    );
  }

  try {
    const token = await exchangeCodeForToken({ code, shopId });
    const externalId = String(shopId);
    const expireSeconds =
      typeof token.expire_in === "number" && token.expire_in > 0
        ? token.expire_in
        : TOKEN_DEFAULT_EXPIRE_SECONDS;

    // Reconexão: se já existe row CONNECTED com o mesmo shop_id, merge nela
    // e remove o placeholder criado em /connect.
    const existing = await prisma.integrationAccount.findUnique({
      where: {
        accountId_provider_externalAccountId: {
          accountId,
          provider: "SHOPEE",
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
            tokenExpiresAt: new Date(Date.now() + expireSeconds * 1000),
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
          tokenExpiresAt: new Date(Date.now() + expireSeconds * 1000),
          oauthState: null,
          oauthCodeVerifier: null,
          lastSyncError: null,
        },
      });
    }

    return withClearCookie(backTo("/integracoes", { connected: "1" }));
  } catch (err) {
    await prisma.integrationAccount.update({
      where: { id: account.id },
      data: {
        status: "ERROR",
        lastSyncError: err instanceof Error ? err.message : "Unknown error",
      },
    });
    return withClearCookie(
      backTo("/integracoes", { error: "shopee_token_exchange_failed" }),
    );
  }
}
