import { redirect } from "next/navigation";

import { auth } from "@/auth";
import { AppTopbar } from "@/components/app-topbar";
import { prisma } from "@/lib/prisma";
import { sessionHas } from "@/lib/permissions";
import { ProjectsList } from "./projects-list";

export const dynamic = "force-dynamic";

export default async function ProdutosNovosPage() {
  const session = await auth();
  const user = session!.user;

  const sessionAuth = {
    role: user.role,
    permissions: user.permissions,
    linkedSellerId: user.linkedSellerId,
  };
  if (!sessionHas(sessionAuth, "ver_projetos")) {
    redirect("/");
  }
  const canEdit = sessionHas(sessionAuth, "editar_projetos");

  const projects = await prisma.project.findMany({
    where: { accountId: user.accountId, type: "PRODUTOS_NOVOS" },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      name: true,
      status: true,
      statusChangedAt: true,
      createdAt: true,
      parentProjectId: true,
      parent: { select: { name: true } },
      // Última entry com status=finalizada. Permite projetos que voltaram
      // pra andamento ainda manterem registro de quando finalizaram antes.
      statusLogs: {
        where: { status: "finalizada" },
        orderBy: { enteredAt: "desc" },
        take: 1,
        select: { enteredAt: true },
      },
      // Campanha mais recente vinculada a esse projeto (via Campaign.projectId).
      // Renderizada como chip "Campanha: X" no card. Vazio quando nunca houve spawn.
      campaigns: {
        orderBy: { createdAt: "desc" },
        take: 1,
        select: { id: true, name: true, status: true },
      },
      _count: { select: { items: true, children: true } },
    },
  });

  return (
    <>
      <AppTopbar
        title="Produtos Novos"
        user={{ name: user.name, email: user.email }}
        backHref="/gestao/comercial/projeto"
        parents={[
          { label: "Gestão", href: "/gestao" },
          { label: "Comercial", href: "/gestao/comercial" },
          { label: "Projeto", href: "/gestao/comercial/projeto" },
        ]}
      />
      <main className="flex-1 space-y-6 p-6">
        <ProjectsList
          canEdit={canEdit}
          initial={projects.map((p) => ({
            id: p.id,
            name: p.name,
            status: p.status,
            statusChangedAt: p.statusChangedAt.toISOString(),
            createdAt: p.createdAt.toISOString(),
            finalizedAt: p.statusLogs[0]?.enteredAt.toISOString() ?? null,
            itemsCount: p._count.items,
            parentProjectId: p.parentProjectId,
            parentName: p.parent?.name ?? null,
            linkedCampaignId: p.campaigns[0]?.id ?? null,
            linkedCampaignName: p.campaigns[0]?.name ?? null,
            linkedCampaignStatus: p.campaigns[0]?.status ?? null,
            childrenCount: p._count.children,
          }))}
        />
      </main>
    </>
  );
}
