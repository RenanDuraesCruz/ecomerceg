import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { mlFetch, MlFetchError } from "@/lib/ml-fetch";

// Comissão de venda ML pro preço/categoria/tipo de anúncio dados.
// Proxy de `GET /sites/MLB/listing_prices?price=…&category_id=…&listing_type_id=…`.
// ML retorna 1 ou N objetos (quando listing_type_id é omitido). Filtramos pra
// retornar o que casa com o `listingTypeId` informado.

type MlListingPrice = {
  listing_type_id: string;
  sale_fee_amount?: number;
  sale_fee_details?: {
    percentage_fee?: number;
    fixed_fee?: number;
    gross_amount?: number;
  };
};

export async function GET(request: Request) {
  const session = await auth();
  if (!session?.user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const url = new URL(request.url);
  const priceRaw = url.searchParams.get("price");
  const categoryId = (url.searchParams.get("categoryId") ?? "").trim();
  const listingTypeId = (url.searchParams.get("listingTypeId") ?? "").trim();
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
      userId: session.user.id,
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
    const percentage = match.sale_fee_details?.percentage_fee ?? null;
    return Response.json({
      result: {
        listingTypeId: match.listing_type_id,
        saleFeeAmount: fee,
        saleFeePercentage: percentage,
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
