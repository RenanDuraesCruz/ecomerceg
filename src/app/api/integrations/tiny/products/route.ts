import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { requireSessionWith } from "@/lib/account-scope";

// Busca de produtos do Tiny consultando o ESPELHO LOCAL (`TinyProduct`).
// O espelho é mantido em sincronia via:
//  - Backfill no momento da conexão (`src/lib/tiny-sync.ts`).
//  - Botão "Sincronizar produtos" em /integracoes.
//  - Webhook em `/api/integrations/tiny/webhook` quando produtos mudam no Tiny.
//
// Latência local (~ms) vs upstream (~500ms). Se o produto não existe local,
// significa que está fora de sync — usuário precisa re-sincronizar manualmente.

type ResultItem = {
  id: string;
  sku: string;
  name: string;
  gtin: string;
  cost: number | null;
};

// Extrai o preço de custo do payload bruto do Tiny.
//
// Tiny v3 retorna `precoCusto`/`precoCustoMedio` aninhados dentro de `precos`:
//   { precos: { preco, precoPromocional, precoCusto, precoCustoMedio } }
//
// Mantemos fallback pro top-level e snake_case por compat com payloads
// antigos. Tolerante a string "12,34" ou number direto.
function extractCost(raw: string | null): number | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const precos =
      parsed.precos && typeof parsed.precos === "object"
        ? (parsed.precos as Record<string, unknown>)
        : null;
    const v =
      precos?.precoCusto ??
      precos?.precoCustoMedio ??
      parsed.precoCusto ??
      parsed.preco_custo ??
      parsed.precoCustoMedio;
    if (typeof v === "number" && Number.isFinite(v) && v > 0) return v;
    if (typeof v === "string") {
      const n = Number(v.replace(/\./g, "").replace(",", "."));
      return Number.isFinite(n) && n > 0 ? n : null;
    }
  } catch {
    // ignora
  }
  return null;
}

export async function GET(request: Request) {
  const session = await auth();
  const guard = await requireSessionWith(session);
  if (!guard.ok) return guard.response;

  const account = await prisma.integrationAccount.findFirst({
    where: {
      accountId: guard.accountId,
      provider: "TINY_ERP",
      status: "CONNECTED",
    },
    select: { id: true },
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
  const rawMode = url.searchParams.get("mode");
  const mode: "both" | "name" | "sku" =
    rawMode === "name" || rawMode === "sku" ? rawMode : "both";

  // Filtro adapta ao `mode`:
  //  - "sku":  match EXATO em sku (digitar "12" não casa com "12345").
  //  - "name": match parcial em nome (case-insensitive via SQLite default).
  //  - "both": união dos dois — comportamento padrão.
  const filter =
    mode === "sku"
      ? { sku: q }
      : mode === "name"
        ? { name: { contains: q } }
        : { OR: [{ sku: q }, { name: { contains: q } }] };

  const products = await prisma.tinyProduct.findMany({
    where: {
      accountId: account.id,
      active: true,
      ...filter,
    },
    orderBy: { name: "asc" },
    take: limit,
    select: {
      externalId: true,
      sku: true,
      name: true,
      gtin: true,
      raw: true,
    },
  });

  const items: ResultItem[] = products.map((p) => ({
    id: p.externalId,
    sku: p.sku ?? "",
    name: p.name,
    gtin: p.gtin ?? "",
    cost: extractCost(p.raw),
  }));

  return Response.json({ items });
}
