import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { mlFetch, MlFetchError } from "@/lib/ml-fetch";

// Estimativa do custo de frete ML.
//
// Proxy autenticado pra `/users/{user_id}/shipping_options/free?dimensions=…&
// category_id=…&listing_type_id=…&item_price=…&condition=…&mode=me2&
// logistic_type=drop_off&zip_code=…&verbose=true`.
//
// Retorna `{result: {listCost, discount, sellerCost}}`:
//  - `listCost`: custo cheio do frete pra cobertura Brasil-todo.
//  - `discount`: subsídio do ML quando o seller oferece frete grátis (varia
//    com loyal status do seller, listing_type Premium, preço acima de R$79
//    em algumas categorias). Quando o ML não subsidia, vem 0.
//  - `sellerCost = listCost - discount` — o que efetivamente sai do bolso
//    do vendedor SE ele oferecer frete grátis.
//
// Quando o seller NÃO oferece frete grátis, o `listCost` ainda serve como
// estimativa do que o COMPRADOR pagará (não entra na margem do vendedor).

type ShippingOptionsResponse = {
  coverage?: {
    all_country?: {
      list_cost?: number;
      discount?: {
        rate?: number;
        promoted_amount?: number;
        type?: string;
      };
    };
  };
};

const DEFAULT_ZIP = "01310100"; // Av. Paulista — fallback se conta sem CEP

export async function GET(request: Request) {
  const session = await auth();
  if (!session?.user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  const url = new URL(request.url);
  const dimensions = (url.searchParams.get("dimensions") ?? "").trim();
  const categoryId = (url.searchParams.get("categoryId") ?? "").trim();
  const listingTypeId = (url.searchParams.get("listingTypeId") ?? "").trim();
  const itemPriceRaw = url.searchParams.get("itemPrice");
  const condition = (url.searchParams.get("condition") ?? "new").trim();
  const itemPrice = Number(itemPriceRaw);
  if (
    !dimensions ||
    !categoryId ||
    !listingTypeId ||
    !Number.isFinite(itemPrice) ||
    itemPrice <= 0
  ) {
    return Response.json({ result: null });
  }

  const account = await prisma.integrationAccount.findFirst({
    where: {
      userId: session.user.id,
      provider: "MERCADO_LIVRE",
      status: "CONNECTED",
    },
    orderBy: { lastSyncAt: "desc" },
    select: {
      id: true,
      externalAccountId: true,
      accessToken: true,
      refreshToken: true,
      tokenExpiresAt: true,
    },
  });
  if (!account || !account.externalAccountId) {
    return Response.json(
      { error: "Conecte uma conta Mercado Livre em /integracoes" },
      { status: 400 },
    );
  }

  const qs = new URLSearchParams({
    dimensions,
    category_id: categoryId,
    listing_type_id: listingTypeId,
    item_price: String(itemPrice),
    condition,
    mode: "me2",
    logistic_type: "drop_off",
    zip_code: DEFAULT_ZIP,
    verbose: "true",
  });

  try {
    const data = await mlFetch<ShippingOptionsResponse>(
      account,
      `/users/${encodeURIComponent(account.externalAccountId)}/shipping_options/free?${qs.toString()}`,
    );
    const country = data?.coverage?.all_country;
    if (!country || country.list_cost == null) {
      return Response.json({ result: null });
    }
    const listCost = country.list_cost;
    const discountAmount = country.discount?.promoted_amount ?? 0;
    const discountRate = country.discount?.rate ?? null;
    const sellerCost = Math.max(0, listCost - discountAmount);
    return Response.json({
      result: {
        listCost,
        discount: discountAmount,
        discountRate,
        discountType: country.discount?.type ?? null,
        sellerCost,
      },
    });
  } catch (err) {
    if (err instanceof MlFetchError) {
      // 4xx genérico do ML costuma significar input inválido — retorna null
      // graceful pra não quebrar a calculadora (o user vê "—").
      if (err.status >= 400 && err.status < 500) {
        return Response.json({ result: null });
      }
      return Response.json(
        { error: `ML ${err.status}: ${err.body || err.message}` },
        { status: 502 },
      );
    }
    return Response.json(
      { error: err instanceof Error ? err.message : "Erro ML" },
      { status: 502 },
    );
  }
}
