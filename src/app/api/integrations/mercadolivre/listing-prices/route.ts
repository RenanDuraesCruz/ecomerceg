import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { requireSessionWith } from "@/lib/account-scope";
import { mlFetch, MlFetchError } from "@/lib/ml-fetch";

// Comissão de venda ML pro preço/categoria/tipo de anúncio dados.
// Proxy de `GET /sites/MLB/listing_prices?price=…&category_id=…&listing_type_id=…`.
// ML retorna 1 ou N objetos (quando listing_type_id é omitido). Filtramos pra
// retornar o que casa com o `listingTypeId` informado.

type MlListingPrice = {
  listing_type_id: string;
  sale_fee_amount?: number;
  sale_fee_details?: {
    percentage_fee?: number;     // % total (inclui financing_add_on em Premium)
    meli_percentage_fee?: number; // % "base" ML (sem add-ons)
    fixed_fee?: number;           // Taxa fixa de ticket baixo
    gross_amount?: number;        // valor bruto antes de descontos
    financing_add_on_fee?: number; // custo de parcelamento (Premium)
  };
};

export async function GET(request: Request) {
  const session = await auth();
  const guard = await requireSessionWith(session);
  if (!guard.ok) return guard.response;

  const url = new URL(request.url);
  const priceRaw = url.searchParams.get("price");
  const categoryId = (url.searchParams.get("categoryId") ?? "").trim();
  const listingTypeId = (url.searchParams.get("listingTypeId") ?? "").trim();
  // logistic_type afeta o cálculo (drop_off / cross_docking / fulfillment /
  // self_service / xd_drop_off). Default "drop_off" — Mercado Envios padrão.
  const logisticType =
    (url.searchParams.get("logisticType") ?? "drop_off").trim() || "drop_off";
  const price = Number(priceRaw);
  if (
    !priceRaw ||
    !Number.isFinite(price) ||
    price <= 0 ||
    !categoryId ||
    !listingTypeId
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
      accessToken: true,
      refreshToken: true,
      tokenExpiresAt: true,
    },
  });
  if (!account) {
    return Response.json(
      { error: "Conecte uma conta Mercado Livre em /integracoes" },
      { status: 400 },
    );
  }

  const qs = new URLSearchParams({
    price: String(price),
    category_id: categoryId,
    listing_type_id: listingTypeId,
    currency_id: "BRL",
    logistic_type: logisticType,
  });
  try {
    const data = await mlFetch<MlListingPrice | MlListingPrice[]>(
      account,
      `/sites/MLB/listing_prices?${qs.toString()}`,
    );
    const list = Array.isArray(data) ? data : [data];
    const match = list.find((d) => d.listing_type_id === listingTypeId);
    if (!match) return Response.json({ result: null });
    const fee = match.sale_fee_amount ?? 0;
    const details = match.sale_fee_details ?? {};
    // % base do ML (sem financing add-on); cai pra percentage_fee se ausente.
    const baseMeliPct = details.meli_percentage_fee ?? details.percentage_fee ?? null;
    // Comissão variável (R$) = fee total − taxa fixa de ticket baixo.
    const fixedFee = details.fixed_fee ?? 0;
    const variableAmount = Math.max(0, fee - fixedFee);
    return Response.json({
      result: {
        listingTypeId: match.listing_type_id,
        saleFeeAmount: fee,
        // Percentual "base" (mais útil pra exibir; corresponde ao que o
        // simulador mostra como "Tarifa de venda X%").
        saleFeePercentage: baseMeliPct,
        totalPercentage: details.percentage_fee ?? null,
        fixedFee,
        variableAmount,
        financingAddOnFee: details.financing_add_on_fee ?? null,
      },
    });
  } catch (err) {
    if (err instanceof MlFetchError) {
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
