import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { requireSessionWith } from "@/lib/account-scope";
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
  const guard = await requireSessionWith(session);
  if (!guard.ok) return guard.response;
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
      accountId: guard.accountId,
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

  const baseQs = {
    dimensions,
    category_id: categoryId,
    listing_type_id: listingTypeId,
    item_price: String(itemPrice),
    condition,
    mode: "me2",
    logistic_type: "drop_off",
    zip_code: DEFAULT_ZIP,
    verbose: "true",
  };

  // ML tem várias variações deste endpoint que retornam valores diferentes:
  //  - /users/{id}/shipping_options/free?... — cenário "se você oferecesse
  //    frete grátis"; retorna list_cost + discount (subsídio ML).
  //  - /users/{id}/shipping_options/free?free_method=optional — cenário
  //    "não oferece frete grátis"; ML pode cobrar uma taxa do vendedor
  //    mesmo assim (pós-março/2026).
  //  - /users/{id}/shipping_options?... (sem /free) — modo "padrão" sem
  //    flag, retorna o frete que o comprador pagaria.
  // Tentamos os 3 e usamos o que reflete melhor o cenário real. Loga todas
  // as respostas no dev pra debug.
  const variants: { name: string; path: string; extra: Record<string, string> }[] = [
    { name: "free-default", path: "/shipping_options/free", extra: {} },
    {
      name: "free-optional",
      path: "/shipping_options/free",
      extra: { free_method: "optional" },
    },
    {
      name: "free-mandatory",
      path: "/shipping_options/free",
      extra: { free_method: "mandatory" },
    },
    { name: "standard", path: "/shipping_options", extra: {} },
  ];

  type VariantResult = {
    name: string;
    listCost: number | null;
    discount: number;
    discountRate: number | null;
    discountType: string | null;
    sellerCost: number;
  };

  const results: VariantResult[] = [];
  for (const v of variants) {
    const qs = new URLSearchParams({ ...baseQs, ...v.extra });
    try {
      const data = await mlFetch<ShippingOptionsResponse>(
        account,
        `/users/${encodeURIComponent(account.externalAccountId)}${v.path}?${qs.toString()}`,
      );
      const country = data?.coverage?.all_country;
      const listCost = country?.list_cost ?? null;
      const discountAmount = country?.discount?.promoted_amount ?? 0;
      const discountRate = country?.discount?.rate ?? null;
      const sellerCost = listCost != null ? Math.max(0, listCost - discountAmount) : 0;
      results.push({
        name: v.name,
        listCost,
        discount: discountAmount,
        discountRate,
        discountType: country?.discount?.type ?? null,
        sellerCost,
      });
      // Log estruturado pra debug — ajuda a comparar com o simulador.
      console.log(
        `[shipping-cost] variant=${v.name}: list=${listCost} discount=${discountAmount} sellerCost=${sellerCost}`,
      );
    } catch (err) {
      console.warn(
        `[shipping-cost] variant=${v.name} failed:`,
        err instanceof Error ? err.message : err,
      );
      results.push({
        name: v.name,
        listCost: null,
        discount: 0,
        discountRate: null,
        discountType: null,
        sellerCost: 0,
      });
    }
  }

  // Estratégia de escolha: pega a variante que retornou maior `sellerCost`
  // (o que melhor representa "ML cobra X do vendedor"). Se nenhuma cobrar,
  // cai pro free-default (subsídio).
  const chosen =
    results.reduce<VariantResult | null>((acc, r) => {
      if (r.listCost == null) return acc;
      if (!acc) return r;
      return r.sellerCost > acc.sellerCost ? r : acc;
    }, null) ?? results.find((r) => r.listCost != null) ?? null;

  if (!chosen) return Response.json({ result: null });

  try {
    return Response.json({
      result: {
        listCost: chosen.listCost,
        discount: chosen.discount,
        discountRate: chosen.discountRate,
        discountType: chosen.discountType,
        sellerCost: chosen.sellerCost,
        // Pra debug visível no client: qual variante usamos + todos os resultados.
        chosenVariant: chosen.name,
        allVariants: results,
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
