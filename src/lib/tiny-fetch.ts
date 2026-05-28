import { prisma } from "@/lib/prisma";
import { TINY, refreshAccessToken, type TinyTokenResponse } from "@/lib/tiny";
import { MAX_NET_RETRIES, isTransientNetworkError } from "@/lib/net-retry";

const REFRESH_BUFFER_MS = 60_000;
const MAX_429_RETRIES = 5;
// 401 só vale 1 retry (refresh + tenta de novo). 429 pode acontecer várias
// vezes em sync de catálogos grandes; retentamos com backoff respeitando o
// Retry-After do servidor.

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
  let refresh401Done = false;
  let retry429Count = 0;
  let netRetries = 0;

  while (true) {
    let res: Response;
    try {
      res = await fetch(`${TINY.API_BASE}${path}`, {
        ...init,
        headers: {
          Accept: "application/json",
          ...(init.headers ?? {}),
          Authorization: `Bearer ${token}`,
        },
      });
    } catch (err) {
      if (netRetries < MAX_NET_RETRIES && isTransientNetworkError(err)) {
        netRetries += 1;
        await new Promise((r) => setTimeout(r, 500 * netRetries));
        continue;
      }
      throw err;
    }

    if (res.ok) {
      try {
        return (await res.json()) as T;
      } catch (err) {
        // Corpo pode ser cortado no meio da leitura mesmo após os headers.
        if (netRetries < MAX_NET_RETRIES && isTransientNetworkError(err)) {
          netRetries += 1;
          await new Promise((r) => setTimeout(r, 500 * netRetries));
          continue;
        }
        throw err;
      }
    }

    if (res.status === 401 && !refresh401Done && account.refreshToken) {
      refresh401Done = true;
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

    if (res.status === 429 && retry429Count < MAX_429_RETRIES) {
      retry429Count += 1;
      // Backoff respeitando Retry-After se vier; senão, exponencial 2s, 4s…
      const retryAfter = Number(res.headers.get("Retry-After") ?? "0");
      const exponentialMs = Math.min(2 ** retry429Count, 30) * 1000;
      const delayMs = retryAfter > 0
        ? Math.min(Math.max(retryAfter, 1), 60) * 1000
        : exponentialMs;
      await new Promise((r) => setTimeout(r, delayMs));
      continue;
    }

    const body = await res.text().catch(() => "");
    throw new TinyFetchError(`Tiny ${res.status} em ${path}`, res.status, body);
  }
}
