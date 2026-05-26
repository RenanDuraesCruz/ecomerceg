import { notFound, redirect } from "next/navigation";

import { auth } from "@/auth";
import { AppTopbar } from "@/components/app-topbar";
import { prisma } from "@/lib/prisma";
import { isSellerRestricted } from "@/lib/account-scope";
import { sessionHas } from "@/lib/permissions";
import { type CampaignStatus, isCampaignStatus } from "@/lib/campaigns";
import { CampaignDetail } from "./campaign-detail";

export const dynamic = "force-dynamic";

export default async function CampanhaDetailPage(
  props: PageProps<"/gestao/comercial/campanhas/anuncios/[id]">,
) {
  const session = await auth();
  const user = session!.user;
  const { id } = await props.params;

  const sessionAuth = {
    role: user.role,
    permissions: user.permissions,
    linkedSellerId: user.linkedSellerId,
  };
  if (!sessionHas(sessionAuth, "ver_campanhas")) {
    redirect("/");
  }
  const canEdit = sessionHas(sessionAuth, "editar_campanha");
  const canDelete = sessionHas(sessionAuth, "deletar_campanha");
  const canPublish = sessionHas(sessionAuth, "publicar_anuncio_ml");

  const [campaign, sellers] = await Promise.all([
    prisma.campaign.findUnique({
      where: { id },
      include: {
        sellers: { include: { seller: { select: { id: true, name: true, active: true } } } },
        items: {
          orderBy: { createdAt: "asc" },
          include: {
            projectItem: { select: { id: true, sku: true, name: true } },
          },
        },
        statusLogs: { orderBy: { enteredAt: "asc" } },
        project: {
          select: {
            id: true,
            name: true,
            parentProjectId: true,
            parent: { select: { id: true, name: true } },
            children: {
              orderBy: { createdAt: "asc" },
              select: { id: true, name: true },
            },
          },
        },
      },
    }),
    prisma.seller.findMany({
      where: { accountId: user.accountId, active: true },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
  ]);

  if (!campaign || campaign.accountId !== user.accountId) {
    notFound();
  }
  if (isSellerRestricted(user)) {
    const linked = user.linkedSellerId;
    if (!linked || !campaign.sellers.some((s) => s.seller.id === linked)) {
      notFound();
    }
  }

  const status: CampaignStatus = isCampaignStatus(campaign.status)
    ? campaign.status
    : "em_andamento";

  return (
    <>
      <AppTopbar
        title={campaign.name}
        subtitle={campaign.productFamily ?? undefined}
        user={{ name: user.name, email: user.email }}
        backHref="/gestao/comercial/campanhas/anuncios"
        parents={[
          { label: "Gestão", href: "/gestao" },
          { label: "Comercial", href: "/gestao/comercial" },
          { label: "Campanhas", href: "/gestao/comercial/campanhas" },
          {
            label: "Campanha de Anúncios",
            href: "/gestao/comercial/campanhas/anuncios",
          },
        ]}
      />
      <main className="flex-1 space-y-6 p-6">
        <CampaignDetail
          canEdit={canEdit}
          canDelete={canDelete}
          canPublish={canPublish}
          sellers={sellers}
          initial={{
            id: campaign.id,
            name: campaign.name,
            productFamily: campaign.productFamily,
            status,
            startDate: campaign.startDate.toISOString().slice(0, 10),
            endDate: campaign.endDate?.toISOString().slice(0, 10) ?? null,
            notes: campaign.notes,
            sellerIds: campaign.sellers.map((s) => s.sellerId),
            // Quando o item está linkado a um ProjectItem, sku e nome são
            // refletidos do projeto (read-only no UI). Sem link, usa snapshot.
            items: campaign.items.map((i) => ({
              id: i.id,
              projectItemId: i.projectItemId,
              sku: i.projectItem?.sku ?? i.sku,
              title: i.projectItem?.name || i.title,
              description: i.description,
              salePrice: i.salePrice,
              promoPrice: i.promoPrice,
              cost: i.cost,
              availableQuantity: i.availableQuantity,
            })),
          }}
          statusLogs={campaign.statusLogs.map((l) => ({
            status: l.status,
            enteredAt: l.enteredAt.toISOString(),
            note: l.note,
          }))}
          origin={
            campaign.project
              ? {
                  projectId: campaign.project.id,
                  projectName: campaign.project.name,
                  parent: campaign.project.parent
                    ? {
                        id: campaign.project.parent.id,
                        name: campaign.project.parent.name,
                      }
                    : null,
                  children: campaign.project.children.map((ch) => ({
                    id: ch.id,
                    name: ch.name,
                  })),
                }
              : null
          }
        />
      </main>
    </>
  );
}
