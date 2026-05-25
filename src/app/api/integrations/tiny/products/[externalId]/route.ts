import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { requireSessionWith } from "@/lib/account-scope";
import { tinyFetch, TinyFetchError } from "@/lib/tiny-fetch";

// Retorna detalhe de um produto Tiny pelo `externalId` (id do Tiny). Usado
// quando o usuário seleciona um componente de Kit/Fabricado e precisamos da
// `unidade` pra mostrar inline (evita o usuário digitar "1" achando que é UN
// quando na verdade o produto é vendido em metros, kg etc.).
//
// Faz roundtrip direto na API do Tiny — `unidade` não é colunizada em
// `TinyProduct`, então não dá pra responder pelo cache. Latência ~300-500ms,
// ok pra ação manual de seleção.

type RawUnidade = string | { sigla?: string | null; descricao?: string | null } | null | undefined;

type ProductDetail = {
  id?: number | string;
  sku?: string | null;
  descricao?: string | null;
  nome?: string | null;
  gtin?: string | null;
  unidade?: RawUnidade;
};

function pickUnit(u: RawUnidade): string | null {
  if (!u) return null;
  if (typeof u === "string") return u.trim() || null;
  return u.sigla?.trim() ?? null;
}

function pickName(raw: ProductDetail): string {
  return (raw.descricao ?? raw.nome ?? "").trim();
}

export async function GET(
  _request: Request,
  ctx: RouteContext<"/api/integrations/tiny/products/[externalId]">,
) {
  const session = await auth();
  const guard = await requireSessionWith(session);
  if (!guard.ok) return guard.response;

  const account = await prisma.integrationAccount.findFirst({
    where: {
      accountId: guard.accountId,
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

  const { externalId } = await ctx.params;
  if (!externalId.trim()) {
    return Response.json({ error: "externalId vazio" }, { status: 400 });
  }

  try {
    type ApiShape = { produto?: ProductDetail } & ProductDetail;
    const data = await tinyFetch<ApiShape>(
      account,
      `/produtos/${encodeURIComponent(externalId)}`,
    );
    const raw: ProductDetail =
      data && typeof data === "object" && "produto" in data && data.produto
        ? data.produto
        : (data as ProductDetail);
    return Response.json({
      id: String(raw.id ?? externalId),
      sku: raw.sku ?? null,
      name: pickName(raw),
      gtin: raw.gtin ?? null,
      unit: pickUnit(raw.unidade),
    });
  } catch (err) {
    const status = err instanceof TinyFetchError ? err.status : 502;
    const message =
      err instanceof TinyFetchError
        ? `Tiny ${err.status}: ${err.body || err.message}`
        : err instanceof Error
          ? err.message
          : "Erro Tiny";
    return Response.json({ error: message }, { status });
  }
}
