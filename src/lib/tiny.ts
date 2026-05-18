import { generatePkcePair, generateState } from "@/lib/mercadolivre";

// Tiny ERP API v3 — OAuth 2.0 via Keycloak da Olist. Espelho de
// `mercadolivre.ts`: PKCE S256, scope inclui `offline_access` pra refresh_token,
// `openid` pra id_token (extraímos `sub` como externalAccountId sem chamada extra).
const TINY_AUTHORIZE_URL =
  "https://accounts.tiny.com.br/realms/tiny/protocol/openid-connect/auth";
const TINY_TOKEN_URL =
  "https://accounts.tiny.com.br/realms/tiny/protocol/openid-connect/token";
const TINY_API_BASE = "https://api.tiny.com.br/public-api/v3";
const TINY_SCOPES = "openid offline_access";

export { generatePkcePair, generateState };

function requireEnv(
  name: "TINY_CLIENT_ID" | "TINY_CLIENT_SECRET" | "TINY_REDIRECT_URI",
) {
  const value = process.env[name];
  if (!value) {
    throw new Error(
      `Variável ${name} não configurada. Preencha o .env com as credenciais do app Tiny ERP.`,
    );
  }
  return value;
}

export function buildAuthorizeUrl(opts: { state: string; codeChallenge: string }) {
  const url = new URL(TINY_AUTHORIZE_URL);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("client_id", requireEnv("TINY_CLIENT_ID"));
  url.searchParams.set("redirect_uri", requireEnv("TINY_REDIRECT_URI"));
  url.searchParams.set("scope", TINY_SCOPES);
  url.searchParams.set("state", opts.state);
  url.searchParams.set("code_challenge", opts.codeChallenge);
  url.searchParams.set("code_challenge_method", "S256");
  return url.toString();
}

export type TinyTokenResponse = {
  access_token: string;
  refresh_token: string;
  token_type: string;
  expires_in: number;
  refresh_expires_in?: number;
  scope?: string;
  id_token?: string;
};

export async function exchangeCodeForToken(opts: {
  code: string;
  codeVerifier: string;
}): Promise<TinyTokenResponse> {
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    client_id: requireEnv("TINY_CLIENT_ID"),
    client_secret: requireEnv("TINY_CLIENT_SECRET"),
    redirect_uri: requireEnv("TINY_REDIRECT_URI"),
    code: opts.code,
    code_verifier: opts.codeVerifier,
  });

  const res = await fetch(TINY_TOKEN_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    },
    body,
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Falha ao trocar code por token Tiny (${res.status}): ${text}`);
  }
  return (await res.json()) as TinyTokenResponse;
}

export async function refreshAccessToken(
  refreshToken: string,
): Promise<TinyTokenResponse> {
  const body = new URLSearchParams({
    grant_type: "refresh_token",
    client_id: requireEnv("TINY_CLIENT_ID"),
    client_secret: requireEnv("TINY_CLIENT_SECRET"),
    refresh_token: refreshToken,
  });

  const res = await fetch(TINY_TOKEN_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    },
    body,
  });
  if (!res.ok) {
    throw new Error(
      `Falha ao renovar token Tiny (${res.status}): ${await res.text()}`,
    );
  }
  return (await res.json()) as TinyTokenResponse;
}

// Decode do payload (segundo segmento) de um JWT — sem validação de assinatura,
// só pra extrair o `sub` que vira `externalAccountId`. Keycloak retorna o id da
// conta Tiny no claim `sub`. Sem `id_token`, fica null (caller decide o fallback).
export function decodeJwtSub(idToken: string | undefined): string | null {
  if (!idToken) return null;
  const parts = idToken.split(".");
  if (parts.length < 2) return null;
  try {
    const padded = parts[1].padEnd(
      parts[1].length + ((4 - (parts[1].length % 4)) % 4),
      "=",
    );
    const base64 = padded.replace(/-/g, "+").replace(/_/g, "/");
    const payload = JSON.parse(Buffer.from(base64, "base64").toString("utf8")) as {
      sub?: string;
    };
    return payload.sub ?? null;
  } catch {
    return null;
  }
}

export const TINY = {
  AUTHORIZE_URL: TINY_AUTHORIZE_URL,
  TOKEN_URL: TINY_TOKEN_URL,
  API_BASE: TINY_API_BASE,
  SCOPES: TINY_SCOPES,
};
