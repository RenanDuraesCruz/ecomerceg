import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { tinyFetch, TinyFetchError } from "@/lib/tiny-fetch";

// Estrutura assumida da resposta de `/produtos` na Tiny API v3. Se o formato
// real diferir, ajustamos o mapeamento aqui sem impactar o consumer (o front
// recebe sempre `{ items: [{ id, sku, name, gtin }] }`).
type TinyProduct = {
  id?: number | string;
  sku?: string | null;
  nome?: string | null;
  descricao?: string | null;
  gtin?: string | null;
};

type TinyProductSearchResponse = {
  itens?: TinyProduct[];
};

type ResultItem = { id: string; sku: string; name: string; gtin: string };

function mapProduct(p: TinyProduct): ResultItem {
  return {
    id: p.id != null ? String(p.id) : "",
    sku: p.sku ?? "",
    name: p.nome ?? "",
    gtin: p.gtin ?? "",
  };
}

// Detecta o tipo de busca pra evitar chamadas inúteis. Heurísticas:
//  - GTIN/EAN: só dígitos, comprimento típico (8/12/13/14).
//  - SKU: tem dígito ou hífen (ex.: "ACAB-C40-001", "12345").
//  - Nome: sempre dispara (cobre busca textual livre).
// Múltiplas chamadas podem dispará-las em paralelo; merge por id no final.
function pickQueries(q: string): Array<"nome" | "sku" | "gtin"> {
  const out: Array<"nome" | "sku" | "gtin"> = ["nome"];
  const isAllDigits = /^\d+$/.test(q);
  const hasDigitOrDash = /[\d-]/.test(q);
  if (hasDigitOrDash) out.push("sku");
  if (isAllDigits && [8, 12, 13, 14].includes(q.length)) out.push("gtin");
  return out;
}

export async function GET(request: Request) {
  const session = await auth();
  if (!session?.user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const account = await prisma.integrationAccount.findFirst({
    where: {
      userId: session.user.id,
      provider: "TINY_ERP",
      status: "CONNECTED",
    },
    select: {
      id: true,
      accessToken: true,
      refreshToken: true,
      tokenExpiresAt: true,
    },
  });
  if (!account) {
    return Response.json(
      { error: "Conecte o Tiny ERP em /integracoes" },
      { status: 400 },
    );
  }

  const url = new URL(request.url);
  const q = (url.searchParams.get("q") ?? "").trim();
  if (q.length < 2) {
    return Response.json({ items: [] });
  }
  const limit = Math.min(
    50,
    Math.max(1, Number(url.searchParams.get("limit") ?? "20")),
  );

  const queries = pickQueries(q);

  try {
    // Paralelas, com Promise.allSettled pra não derrubar a busca toda se uma
    // delas falhar (ex.: 422 num filtro inválido).
    const responses = await Promise.allSettled(
      queries.map((field) =>
        tinyFetch<TinyProductSearchResponse>(
          account,
          `/produtos?${field}=${encodeURIComponent(q)}&limit=${limit}`,
        ),
      ),
    );

    // Se TODAS falharam, retorna o erro da primeira pra dar feedback útil.
    const allFailed = responses.every((r) => r.status === "rejected");
    if (allFailed) {
      const first = responses[0];
      if (first.status === "rejected") throw first.reason;
    }

    // Merge por id, preservando a primeira ocorrência (rank: nome > sku > gtin).
    const seen = new Map<string, ResultItem>();
    for (const r of responses) {
      if (r.status !== "fulfilled") continue;
      for (const p of r.value.itens ?? []) {
        const mapped = mapProduct(p);
        if (!mapped.id) continue;
        if (seen.has(mapped.id)) continue;
        seen.set(mapped.id, mapped);
        if (seen.size >= limit) break;
      }
      if (seen.size >= limit) break;
    }
    return Response.json({ items: Array.from(seen.values()) });
  } catch (err) {
    if (err instanceof TinyFetchError) {
      return Response.json(
        { error: `Tiny ${err.status}: ${err.message}` },
        { status: err.status === 401 ? 401 : 502 },
      );
    }
    return Response.json(
      { error: err instanceof Error ? err.message : "Erro inesperado" },
      { status: 500 },
    );
  }
}
