import { createHash, randomBytes } from "crypto";

const ML_AUTHORIZE_URL = "https://auth.mercadolivre.com.br/authorization";
const ML_TOKEN_URL = "https://api.mercadolibre.com/oauth/token";
const ML_API_BASE = "https://api.mercadolibre.com";

function base64url(buffer: Buffer) {
  return buffer
    .toString("base64")
    .replace(/=+$/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

export function generatePkcePair() {
  const verifier = base64url(randomBytes(32));
  const challenge = base64url(createHash("sha256").update(verifier).digest());
  return { verifier, challenge };
}

export function generateState() {
  return base64url(randomBytes(24));
}

function requireEnv(name: "ML_CLIENT_ID" | "ML_CLIENT_SECRET" | "ML_REDIRECT_URI") {
  const value = process.env[name];
  if (!value) {
    throw new Error(
      `Variável ${name} não configurada. Preencha o .env com as credenciais do app Mercado Livre.`,
    );
  }
  return value;
}

export function buildAuthorizeUrl(opts: { state: string; codeChallenge: string }) {
  const url = new URL(ML_AUTHORIZE_URL);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("client_id", requireEnv("ML_CLIENT_ID"));
  url.searchParams.set("redirect_uri", requireEnv("ML_REDIRECT_URI"));
  url.searchParams.set("state", opts.state);
  url.searchParams.set("code_challenge", opts.codeChallenge);
  url.searchParams.set("code_challenge_method", "S256");
  return url.toString();
}

export type MlTokenResponse = {
  access_token: string;
  refresh_token: string;
  token_type: string;
  expires_in: number;
  scope: string;
  user_id: number;
};

export async function exchangeCodeForToken(opts: {
  code: string;
  codeVerifier: string;
}): Promise<MlTokenResponse> {
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    client_id: requireEnv("ML_CLIENT_ID"),
    client_secret: requireEnv("ML_CLIENT_SECRET"),
    redirect_uri: requireEnv("ML_REDIRECT_URI"),
    code: opts.code,
    code_verifier: opts.codeVerifier,
  });

  const res = await fetch(ML_TOKEN_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    },
    body,
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Falha ao trocar code por token (${res.status}): ${text}`);
  }
  return (await res.json()) as MlTokenResponse;
}

export async function refreshAccessToken(refreshToken: string): Promise<MlTokenResponse> {
  const body = new URLSearchParams({
    grant_type: "refresh_token",
    client_id: requireEnv("ML_CLIENT_ID"),
    client_secret: requireEnv("ML_CLIENT_SECRET"),
    refresh_token: refreshToken,
  });

  const res = await fetch(ML_TOKEN_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    },
    body,
  });
  if (!res.ok) {
    throw new Error(`Falha ao renovar token (${res.status}): ${await res.text()}`);
  }
  return (await res.json()) as MlTokenResponse;
}

export const ML = {
  AUTHORIZE_URL: ML_AUTHORIZE_URL,
  TOKEN_URL: ML_TOKEN_URL,
  API_BASE: ML_API_BASE,
};
