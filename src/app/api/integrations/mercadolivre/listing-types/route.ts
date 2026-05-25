import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { requireSessionWith } from "@/lib/account-scope";
import { mlFetch, MlFetchError } from "@/lib/ml-fetch";

// Tipos de anúncio do ML pra MLB. Endpoint upstream `/sites/MLB/listing_types`
// devolve todas as modalidades (free/bronze/silver/gold/gold_pro/gold_special).
// Pra UI expomos só "Clássico" (gold_special) e "Premium" (gold_pro) — os
// outros são deprecated ou grátis (sem custo de exposição).

type RawListingType = {
  id: string;
  name: string;
  site_id?: string;
};

const ALLOWED = new Set(["gold_special", "gold_pro"]);
const LABELS: Record<string, string> = {
  gold_special: "Clássico",
  gold_pro: "Premium",
};

export async function GET() {
  const session = await auth();
  const guard = await requireSessionWith(session);
  if (!guard.ok) return guard.response;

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
    const all = await mlFetch<RawListingType[]>(
      account,
      `/sites/MLB/listing_types`,
    );
    const items = (all ?? [])
      .filter((t) => ALLOWED.has(t.id))
      .map((t) => ({ id: t.id, name: LABELS[t.id] ?? t.name }));
    return Response.json({ items });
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
