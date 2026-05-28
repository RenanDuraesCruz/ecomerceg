import { createHmac } from "crypto";

export { generateState } from "./mercadolivre";

const SHOPEE_BASE_URL_DEFAULT = "https://partner.test-stable.shopeemobile.com";

export const SHOPEE_PARTNER_AUTH_PATH = "/api/v2/shop/auth_partner";
export const SHOPEE_TOKEN_GET_PATH = "/api/v2/auth/token/get";
export const SHOPEE_TOKEN_REFRESH_PATH = "/api/v2/auth/access_token/get";

const ENV_NAMES = [
  "SHOPEE_PARTNER_ID",
  "SHOPEE_PARTNER_KEY",
  "SHOPEE_REDIRECT_URI",
] as const;
type RequiredEnvName = (typeof ENV_NAMES)[number];

function requireEnv(name: RequiredEnvName) {
  const value = process.env[name];
  if (!value) {
    throw new Error(
      `Variável ${name} não configurada. Preencha o .env com as credenciais do app Shopee Open Platform.`,
    );
  }
  return value;
}

function getBaseUrl() {
  return process.env.SHOPEE_BASE_URL?.trim() || SHOPEE_BASE_URL_DEFAULT;
}

function nowSeconds() {
  return Math.floor(Date.now() / 1000);
}

// HMAC-SHA256(partner_key, partner_id + path + ts [+ access_token] [+ shop_id])
// em hex lowercase. Chamadas públicas (authorize, token/get, refresh) usam
// só path+ts. Chamadas autenticadas adicionam access_token + shop_id.
export function signRequest(opts: {
  path: string;
  timestamp: number;
  accessToken?: string;
  shopId?: string | number;
}): { sign: string; partnerId: string; timestamp: number } {
  const partnerId = requireEnv("SHOPEE_PARTNER_ID");
  const key = requireEnv("SHOPEE_PARTNER_KEY");
  const base =
    partnerId +
    opts.path +
    String(opts.timestamp) +
    (opts.accessToken ?? "") +
    (opts.shopId !== undefined ? String(opts.shopId) : "");
  const sign = createHmac("sha256", key).update(base).digest("hex");
  return { sign, partnerId, timestamp: opts.timestamp };
}

export function buildAuthorizeUrl(_opts: { state: string }) {
  // state não vai na URL Shopee — Shopee não propaga state nativo.
  // O caller persiste o state em cookie httpOnly + IntegrationAccount.oauthState.
  const ts = nowSeconds();
  const { sign, partnerId } = signRequest({
    path: SHOPEE_PARTNER_AUTH_PATH,
    timestamp: ts,
  });
  const redirect = requireEnv("SHOPEE_REDIRECT_URI");
  const url = new URL(SHOPEE_PARTNER_AUTH_PATH, getBaseUrl());
  url.searchParams.set("partner_id", partnerId);
  url.searchParams.set("timestamp", String(ts));
  url.searchParams.set("sign", sign);
  url.searchParams.set("redirect", redirect);
  return url.toString();
}

export type ShopeeTokenResponse = {
  access_token: string;
  refresh_token: string;
  expire_in: number;
  request_id?: string;
  error?: string;
  message?: string;
};

// Shopee retorna HTTP 200 mesmo em erro de negócio; o campo `error` no body
// é a fonte de verdade.
function ensureOk(json: unknown, status: number): asserts json is Record<string, unknown> {
  if (typeof json !== "object" || json === null) {
    throw new Error(`Resposta inesperada da Shopee (HTTP ${status}): ${JSON.stringify(json)}`);
  }
  const err = (json as Record<string, unknown>).error;
  if (typeof err === "string" && err.length > 0) {
    const msg = (json as Record<string, unknown>).message;
    throw new Error(
      `Shopee retornou erro: ${err}${typeof msg === "string" && msg ? ` — ${msg}` : ""}`,
    );
  }
}

export async function exchangeCodeForToken(opts: {
  code: string;
  shopId: string | number;
}): Promise<ShopeeTokenResponse> {
  const ts = nowSeconds();
  const { sign, partnerId } = signRequest({
    path: SHOPEE_TOKEN_GET_PATH,
    timestamp: ts,
  });
  const url = new URL(SHOPEE_TOKEN_GET_PATH, getBaseUrl());
  url.searchParams.set("partner_id", partnerId);
  url.searchParams.set("timestamp", String(ts));
  url.searchParams.set("sign", sign);

  const res = await fetch(url.toString(), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({
      code: opts.code,
      shop_id: Number(opts.shopId),
      partner_id: Number(partnerId),
    }),
  });

  const json: unknown = await res.json().catch(() => null);
  if (!res.ok && !json) {
    throw new Error(`Falha ao trocar code por token (HTTP ${res.status})`);
  }
  ensureOk(json, res.status);
  return json as unknown as ShopeeTokenResponse;
}

export async function refreshAccessToken(opts: {
  refreshToken: string;
  shopId: string | number;
}): Promise<ShopeeTokenResponse> {
  const ts = nowSeconds();
  const { sign, partnerId } = signRequest({
    path: SHOPEE_TOKEN_REFRESH_PATH,
    timestamp: ts,
  });
  const url = new URL(SHOPEE_TOKEN_REFRESH_PATH, getBaseUrl());
  url.searchParams.set("partner_id", partnerId);
  url.searchParams.set("timestamp", String(ts));
  url.searchParams.set("sign", sign);

  const res = await fetch(url.toString(), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({
      refresh_token: opts.refreshToken,
      shop_id: Number(opts.shopId),
      partner_id: Number(partnerId),
    }),
  });

  const json: unknown = await res.json().catch(() => null);
  if (!res.ok && !json) {
    throw new Error(`Falha ao renovar token Shopee (HTTP ${res.status})`);
  }
  ensureOk(json, res.status);
  return json as unknown as ShopeeTokenResponse;
}

export const SHOPEE = {
  BASE_URL: getBaseUrl,
  PARTNER_AUTH_PATH: SHOPEE_PARTNER_AUTH_PATH,
  TOKEN_GET_PATH: SHOPEE_TOKEN_GET_PATH,
  TOKEN_REFRESH_PATH: SHOPEE_TOKEN_REFRESH_PATH,
};
