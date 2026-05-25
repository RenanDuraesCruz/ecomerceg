import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { requireSessionWith } from "@/lib/account-scope";

const PROJECT_TYPE = "PRODUTOS_NOVOS";

export async function DELETE(
  request: Request,
  ctx: RouteContext<"/api/produtos-novos/[id]/items/[itemId]">,
) {
  const session = await auth();
  const guard = await requireSessionWith(session, "editar_projetos");
  if (!guard.ok) return guard.response;

  const { id, itemId } = await ctx.params;
  const item = await prisma.projectItem.findUnique({
    where: { id: itemId },
    select: {
      id: true,
      sku: true,
      projectId: true,
      project: { select: { accountId: true, type: true } },
    },
  });
  if (
    !item ||
    item.projectId !== id ||
    item.project.accountId !== guard.accountId ||
    item.project.type !== PROJECT_TYPE
  ) {
    return Response.json({ error: "Item não encontrado." }, { status: 404 });
  }

  // Bloqueia se houver CampaignItem linkado — deletar removeria os dados de
  // anúncio associados (CampaignItemAd cascateia via CampaignItem). Cliente
  // pode confirmar e re-chamar com `?force=1` pra prosseguir mesmo assim.
  const url = new URL(request.url);
  const force = url.searchParams.get("force") === "1";
  if (!force) {
    const links = await prisma.campaignItem.findMany({
      where: { projectItemId: itemId },
      select: {
        id: true,
        campaign: { select: { id: true, name: true, status: true } },
        _count: { select: { ads: true } },
      },
    });
    if (links.length > 0) {
      return Response.json(
        {
          error: `Este SKU está em ${links.length} campanha(s) — deletar remove os dados de anúncio.`,
          blockedBy: {
            campaigns: links.map((l) => ({
              id: l.campaign.id,
              name: l.campaign.name,
              status: l.campaign.status,
              ads: l._count.ads,
            })),
          },
        },
        { status: 409 },
      );
    }
  }

  await prisma.projectItem.delete({ where: { id: itemId } });
  return Response.json({ deleted: true });
}
