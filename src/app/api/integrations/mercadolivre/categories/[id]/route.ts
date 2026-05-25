import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { requireSessionWith } from "@/lib/account-scope";
import { mlFetch, MlFetchError } from "@/lib/ml-fetch";

// Retorna detalhe + path_from_root de uma categoria ML. Usado pra mostrar
// "Casa > Banheiros > Acessórios" na UI quando temos só o id salvo.

type CategoryDetail = {
  id: string;
  name: string;
  path_from_root?: { id: string; name: string }[];
  settings?: {
    max_title_length?: number;
    max_pictures_per_item?: number;
    max_description_length?: number;
    catalog_domain?: string;
  };
};

export async function GET(
  _request: Request,
  ctx: RouteContext<"/api/integrations/mercadolivre/categories/[id]">,
) {
  const session = await auth();
  const guard = await requireSessionWith(session);
  if (!guard.ok) return guard.response;
  const { id } = await ctx.params;
  if (!id.trim()) {
    return Response.json({ error: "id vazio" }, { status: 400 });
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

  try {
    const data = await mlFetch<CategoryDetail>(
      account,
      `/categories/${encodeURIComponent(id)}`,
    );
    const path =
      data.path_from_root?.map((p) => p.name).join(" > ") ?? data.name;
    return Response.json({
      id: data.id,
      name: data.name,
      path,
      maxTitleLength: data.settings?.max_title_length ?? null,
      maxPictures: data.settings?.max_pictures_per_item ?? null,
      maxDescriptionLength: data.settings?.max_description_length ?? null,
      catalogDomain: data.settings?.catalog_domain ?? null,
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
