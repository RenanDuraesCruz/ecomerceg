import { prisma } from "@/lib/prisma";
import { TINY, refreshAccessToken, type TinyTokenResponse } from "@/lib/tiny";

const REFRESH_BUFFER_MS = 60_000;

export class TinyFetchError extends Error {
  constructor(message: string, readonly status: number, readonly body?: string) {
    super(message);
    this.name = "TinyFetchError";
  }
}

type Account = {
  id: string;
  accessToken: string | null;
  refreshToken: string | null;
  tokenExpiresAt: Date | null;
};

async function persistRefreshedToken(accountId: string, token: TinyTokenResponse) {
  await prisma.integrationAccount.update({
    where: { id: accountId },
    data: {
      accessToken: token.access_token,
      refreshToken: token.refresh_token,
      tokenExpiresAt: new Date(Date.now() + token.expires_in * 1000),
      scope: token.scope,
      status: "CONNECTED",
      lastSyncError: null,
    },
  });
}

async function ensureFreshToken(account: Account): Promise<string> {
  if (!account.accessToken || !account.refreshToken) {
    throw new TinyFetchError("Conta Tiny não conectada (sem tokens).", 401);
  }
  const expiresAt = account.tokenExpiresAt?.getTime() ?? 0;
  if (expiresAt - Date.now() > REFRESH_BUFFER_MS) {
    return account.accessToken;
  }
  const token = await refreshAccessToken(account.refreshToken);
  await persistRefreshedToken(account.id, token);
  account.accessToken = token.access_token;
  account.refreshToken = token.refresh_token;
  account.tokenExpiresAt = new Date(Date.now() + token.expires_in * 1000);
  return token.access_token;
}

export async function tinyFetch<T = unknown>(
  account: Account,
  path: string,
  init: RequestInit = {},
): Promise<T> {
  let token = await ensureFreshToken(account);
  let attempt = 0;

  while (true) {
    const res = await fetch(`${TINY.API_BASE}${path}`, {
      ...init,
      headers: {
        Accept: "application/json",
        ...(init.headers ?? {}),
        Authorization: `Bearer ${token}`,
      },
    });

    if (res.ok) {
      return (await res.json()) as T;
    }

    if (res.status === 401 && attempt === 0 && account.refreshToken) {
      attempt += 1;
      try {
        const refreshed = await refreshAccessToken(account.refreshToken);
        await persistRefreshedToken(account.id, refreshed);
        token = refreshed.access_token;
        account.accessToken = token;
        account.refreshToken = refreshed.refresh_token;
        continue;
      } catch (err) {
        await prisma.integrationAccount.update({
          where: { id: account.id },
          data: {
            status: "ERROR",
            lastSyncError:
              err instanceof Error
                ? `Token Tiny expirado/revogado: ${err.message}`
                : "Token Tiny expirado/revogado, reconecte a conta.",
          },
        });
        throw new TinyFetchError("Token Tiny expirado ou revogado.", 401);
      }
    }

    if (res.status === 429 && attempt === 0) {
      attempt += 1;
      const retryAfter = Number(res.headers.get("Retry-After") ?? "1");
      const delayMs = Math.min(Math.max(retryAfter, 1), 30) * 1000;
      await new Promise((r) => setTimeout(r, delayMs));
      continue;
    }

    const body = await res.text().catch(() => "");
    throw new TinyFetchError(`Tiny ${res.status} em ${path}`, res.status, body);
  }
}
