import { redirect } from "next/navigation";

import { auth } from "@/auth";
import { AppTopbar } from "@/components/app-topbar";
import { prisma } from "@/lib/prisma";
import { isSellerRestricted } from "@/lib/account-scope";
import { sessionHas } from "@/lib/permissions";
import { CampaignsList } from "./campaigns-list";

export const dynamic = "force-dynamic";

export default async function CampanhasAnunciosPage() {
  const session = await auth();
  const user = session!.user;

  const sessionAuth = {
    role: user.role,
    permissions: user.permissions,
    linkedSellerId: user.linkedSellerId,
  };
  if (!sessionHas(sessionAuth, "ver_campanhas")) {
    redirect("/");
  }
  const canCreate = sessionHas(sessionAuth, "criar_campanha");
  const canEdit = sessionHas(sessionAuth, "editar_campanha");
  const canDelete = sessionHas(sessionAuth, "deletar_campanha");

  const restricted = isSellerRestricted(user);
  const allowedCampaignIds: string[] | null = restricted
    ? user.linkedSellerId
      ? (
          await prisma.campaignSeller.findMany({
            where: { sellerId: user.linkedSellerId },
            select: { campaignId: true },
          })
        ).map((r) => r.campaignId)
      : []
    : null;

  const [campaigns, sellers] = await Promise.all([
    prisma.campaign.findMany({
      where: {
        accountId: user.accountId,
        type: "ANUNCIOS",
        ...(allowedCampaignIds ? { id: { in: allowedCampaignIds } } : {}),
      },
      orderBy: { startDate: "desc" },
      include: {
        sellers: { include: { seller: { select: { id: true, name: true, active: true } } } },
        _count: { select: { items: true } },
      },
    }),
    prisma.seller.findMany({
      where: {
        accountId: user.accountId,
        active: true,
        ...(restricted && user.linkedSellerId ? { id: user.linkedSellerId } : {}),
      },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
  ]);

  return (
    <>
      <AppTopbar
        title="Campanha de Anúncios"
        user={{ name: user.name, email: user.email }}
        backHref="/gestao/comercial/campanhas"
        parents={[
          { label: "Gestão", href: "/gestao" },
          { label: "Comercial", href: "/gestao/comercial" },
          { label: "Campanhas", href: "/gestao/comercial/campanhas" },
        ]}
      />
      <main className="flex-1 space-y-6 p-6">
        <CampaignsList
          canCreate={canCreate}
          canEdit={canEdit}
          canDelete={canDelete}
          initial={campaigns.map((c) => ({
            id: c.id,
            name: c.name,
            productFamily: c.productFamily,
            status: c.status,
            startDate: c.startDate.toISOString().slice(0, 10),
            endDate: c.endDate?.toISOString().slice(0, 10) ?? null,
            statusChangedAt: c.statusChangedAt.toISOString(),
            itemsCount: c._count.items,
            sellers: c.sellers.map((cs) => ({
              id: cs.seller.id,
              name: cs.seller.name,
              active: cs.seller.active,
            })),
          }))}
          sellers={sellers}
        />
      </main>
    </>
  );
}
