// Helpers compartilhados de retry pra falhas de transporte nas chamadas às APIs
// externas (ML, Tiny). Erros de socket (conexão resetada, "other side closed",
// DNS/timeout) chegam como `TypeError: fetch failed` com a causa real em `cause`
// — não são respostas HTTP, então sem retry explícito um único corte derruba o
// sync inteiro. O undici descarta o socket morto no erro, então o retry abre uma
// conexão nova.
export const MAX_NET_RETRIES = 4;

export function isTransientNetworkError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const cause = (err as { cause?: unknown }).cause;
  const code = (cause as { code?: string } | undefined)?.code;
  const TRANSIENT = new Set([
    "UND_ERR_SOCKET",
    "UND_ERR_CONNECT_TIMEOUT",
    "ECONNRESET",
    "ECONNREFUSED",
    "ETIMEDOUT",
    "EPIPE",
  ]);
  if (code && TRANSIENT.has(code)) return true;
  const msg = `${err.message} ${cause instanceof Error ? cause.message : ""}`;
  return /other side closed|socket hang up|terminated|ECONNRESET/i.test(msg);
}
