import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { requireSessionWith } from "@/lib/account-scope";
import { mlFetch, MlFetchError } from "@/lib/ml-fetch";

// Busca categorias do Mercado Livre via /sites/MLB/domain_discovery/search.
// É o mesmo endpoint que o ML usa pra sugerir categorias ao publicar — entrega
// até 10 candidatos a partir dum termo livre, ordenados por relevância
// (`category_id`, `category_name`, `domain_id`, `domain_name`).
//
// Usamos a primeira conta ML CONNECTED do usuário só pra pegar token. Catálogo
// de categorias é igual pra qualquer conta do mesmo site (MLB = Brasil).

type DiscoveryResult = {
  category_id?: string;
  category_name?: string;
  domain_id?: string;
  domain_name?: string;
  attributes?: unknown;
};

export async function GET(request: Request) {
  const session = await auth();
  const guard = await requireSessionWith(session);
  if (!guard.ok) return guard.response;

  const url = new URL(request.url);
  const q = (url.searchParams.get("q") ?? "").trim();
  if (q.length < 2) {
    return Response.json({ items: [] });
  }
  // ML domain_discovery aceita limit em [1, 8] — qualquer outro valor 400s.
  const limit = Math.min(
    8,
    Math.max(1, Number(url.searchParams.get("limit") ?? "8")),
  );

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

  try {
    const results = await mlFetch<DiscoveryResult[]>(
      account,
      `/sites/MLB/domain_discovery/search?limit=${limit}&q=${encodeURIComponent(q)}`,
    );
    return Response.json({
      items: (results ?? []).map((r) => ({
        categoryId: r.category_id ?? "",
        categoryName: r.category_name ?? "",
        domainId: r.domain_id ?? null,
        domainName: r.domain_name ?? null,
      })),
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
