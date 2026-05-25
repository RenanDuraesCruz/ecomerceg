import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { requireSessionWith } from "@/lib/account-scope";
import { mlFetch, MlFetchError } from "@/lib/ml-fetch";

// Atributos/características da categoria ML.
// `/categories/{id}/attributes` devolve a lista COMPLETA — retornamos todos
// os editáveis (descartando `hidden`/`read_only`/`variation_attribute`/`fixed`).
// UI separa obrigatórios (`required || catalog_required`) dos opcionais; ordena
// opcionais por `relevance` (1 = mais importante).

type AttributeTag = {
  required?: boolean;
  catalog_required?: boolean;
  hidden?: boolean;
  read_only?: boolean;
  variation_attribute?: boolean;
  fixed?: boolean;
  [k: string]: unknown;
};

type AttributeValue = {
  id?: string;
  name?: string;
};

type RawAttribute = {
  id: string;
  name: string;
  value_type?: string; // "string" | "list" | "boolean" | "number" | "number_unit" | ...
  values?: AttributeValue[];
  allowed_units?: { id: string; name: string }[];
  default_unit?: string;
  hint?: string;
  tags?: AttributeTag;
  // Validações úteis pra UI (tamanho máximo string, etc.)
  value_max_length?: number;
  // ML expõe `relevance` em alguns atributos (1-5, menor = mais importante).
  // Quando ausente, tratamos como 99 pra mandar pro fim da lista.
  relevance?: number;
};

export async function GET(
  _request: Request,
  ctx: RouteContext<"/api/integrations/mercadolivre/categories/[id]/attributes">,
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
    const all = await mlFetch<RawAttribute[]>(
      account,
      `/categories/${encodeURIComponent(id)}/attributes`,
    );
    const filtered = (all ?? []).filter((a) => {
      const tags = a.tags ?? {};
      return !(
        tags.hidden ||
        tags.read_only ||
        tags.variation_attribute ||
        tags.fixed
      );
    });
    return Response.json({
      attributes: filtered.map((a) => ({
        id: a.id,
        name: a.name,
        valueType: a.value_type ?? "string",
        values: a.values ?? [],
        allowedUnits: a.allowed_units ?? [],
        defaultUnit: a.default_unit ?? null,
        hint: a.hint ?? null,
        maxLength: a.value_max_length ?? null,
        required: Boolean(a.tags?.required || a.tags?.catalog_required),
        relevance:
          typeof a.relevance === "number" && a.relevance > 0
            ? a.relevance
            : 99,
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
