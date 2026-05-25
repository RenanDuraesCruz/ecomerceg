import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { sellerScopeCampaignIds, requireSessionWith } from "@/lib/account-scope";
import { CAMPAIGN_STATUSES, type CampaignStatus } from "@/lib/campaigns";

export async function GET(request: Request) {
  const session = await auth();
  const guard = await requireSessionWith(session, "ver_campanhas");
  if (!guard.ok) return guard.response;

  const url = new URL(request.url);
  const statusParam = url.searchParams.get("status");
  const statusFilter =
    statusParam && (CAMPAIGN_STATUSES as readonly string[]).includes(statusParam)
      ? (statusParam as CampaignStatus)
      : undefined;

  // Aplica restrição de seller — quando ligada, MEMBER só vê campanhas onde
  // está como seller. Sem linkedSeller, vê nada (fail-safe).
  const allowedIds = await sellerScopeCampaignIds(guard.user, prisma);

  const campaigns = await prisma.campaign.findMany({
    where: {
      accountId: guard.accountId,
      ...(statusFilter ? { status: statusFilter } : {}),
      ...(allowedIds ? { id: { in: allowedIds } } : {}),
    },
    orderBy: { startDate: "desc" },
    include: {
      sellers: { include: { seller: { select: { id: true, name: true, active: true } } } },
      _count: { select: { items: true } },
    },
  });

  return Response.json({
    campaigns: campaigns.map((c) => ({
      id: c.id,
      name: c.name,
      productFamily: c.productFamily,
      status: c.status,
      startDate: c.startDate.toISOString().slice(0, 10),
      endDate: c.endDate?.toISOString().slice(0, 10) ?? null,
      statusChangedAt: c.statusChangedAt.toISOString(),
      lastAnalyzedAt: c.lastAnalyzedAt?.toISOString() ?? null,
      notes: c.notes,
      itemsCount: c._count.items,
      sellers: c.sellers.map((s) => ({
        id: s.seller.id,
        name: s.seller.name,
        active: s.seller.active,
      })),
    })),
  });
}

// Standalone removido: campanhas só nascem via spawn de um projeto
// (POST /api/produtos-novos/[id]/spawn-campaign). Mantemos o handler retornando
// 400 pra surfacear o erro caso algum cliente antigo tente chamar.
export async function POST() {
  return Response.json(
    {
      error:
        "Crie campanhas a partir de um projeto em Produtos Novos.",
    },
    { status: 400 },
  );
}
