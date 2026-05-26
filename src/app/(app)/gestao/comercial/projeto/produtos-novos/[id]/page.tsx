import { notFound, redirect } from "next/navigation";

import { auth } from "@/auth";
import { AppTopbar } from "@/components/app-topbar";
import { prisma } from "@/lib/prisma";
import { sessionHas } from "@/lib/permissions";
import type { ProjectWithItems } from "@/types/projects";
import { ProjectDetail } from "./project-detail";

export const dynamic = "force-dynamic";

export default async function ProjectPage({
  params,
}: PageProps<"/gestao/comercial/projeto/produtos-novos/[id]">) {
  const { id } = await params;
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
  const canCreateCampaign = sessionHas(sessionAuth, "criar_campanha");

  const project = await prisma.project.findUnique({
    where: { id },
    include: {
      items: { orderBy: { createdAt: "asc" } },
      statusLogs: { orderBy: { enteredAt: "asc" } },
      parent: { select: { id: true, name: true } },
    },
  });
  if (
    !project ||
    project.accountId !== user.accountId ||
    project.type !== "PRODUTOS_NOVOS"
  ) {
    notFound();
  }

  // Campanha linkada (mais recente). null se nunca houve spawn.
  const linkedCampaign = await prisma.campaign.findFirst({
    where: { projectId: id, accountId: user.accountId },
    orderBy: { createdAt: "desc" },
    select: { id: true, name: true, status: true },
  });

  // Outros projetos da Account pra dropdown de "Mover SKU".
  const otherProjects = await prisma.project.findMany({
    where: { accountId: user.accountId, type: "PRODUTOS_NOVOS", id: { not: id } },
    orderBy: { createdAt: "desc" },
    select: { id: true, name: true, status: true },
  });

  // Sellers ativos pra dialog de "Criar campanha".
  const sellers = await prisma.seller.findMany({
    where: { accountId: user.accountId, active: true },
    orderBy: { name: "asc" },
    select: { id: true, name: true },
  });

  // Mapa de SKUs em outros projetos + campanhas da Account — coluna "Também em".
  const skus = project.items.map((i) => i.sku);
  const alsoInBySku = new Map<
    string,
    { kind: "project" | "campaign"; id: string; name: string }[]
  >();
  if (skus.length > 0) {
    const [otherProjectItems, campaignItems] = await Promise.all([
      prisma.projectItem.findMany({
        where: {
          sku: { in: skus },
          projectId: { not: id },
          project: { accountId: user.accountId, type: "PRODUTOS_NOVOS" },
        },
        select: { sku: true, project: { select: { id: true, name: true } } },
      }),
      prisma.campaignItem.findMany({
        where: {
          sku: { in: skus },
          campaign: { accountId: user.accountId },
        },
        select: { sku: true, campaign: { select: { id: true, name: true } } },
      }),
    ]);
    for (const o of otherProjectItems) {
      const list = alsoInBySku.get(o.sku) ?? [];
      list.push({ kind: "project", id: o.project.id, name: o.project.name });
      alsoInBySku.set(o.sku, list);
    }
    for (const c of campaignItems) {
      const list = alsoInBySku.get(c.sku) ?? [];
      list.push({ kind: "campaign", id: c.campaign.id, name: c.campaign.name });
      alsoInBySku.set(c.sku, list);
    }
  }

  const initial: ProjectWithItems = {
    id: project.id,
    name: project.name,
    status: project.status,
    statusChangedAt: project.statusChangedAt.toISOString(),
    createdAt: project.createdAt.toISOString(),
    parentProjectId: project.parentProjectId,
    parentName: project.parent?.name ?? null,
    linkedCampaign,
    items: project.items.map((i) => ({
      id: i.id,
      sku: i.sku,
      name: i.name,
      createdAt: i.createdAt.toISOString(),
      alsoIn: alsoInBySku.get(i.sku) ?? [],
    })),
    statusLogs: project.statusLogs.map((l) => ({
      status: l.status,
      enteredAt: l.enteredAt.toISOString(),
      note: l.note,
    })),
  };

  return (
    <>
      <AppTopbar
        title={project.name}
        user={{ name: user.name, email: user.email }}
        backHref="/gestao/comercial/projeto/produtos-novos"
        parents={[
          { label: "Gestão", href: "/gestao" },
          { label: "Comercial", href: "/gestao/comercial" },
          { label: "Projeto", href: "/gestao/comercial/projeto" },
          {
            label: "Produtos Novos",
            href: "/gestao/comercial/projeto/produtos-novos",
          },
        ]}
      />
      <main className="flex-1 space-y-6 p-6">
        <ProjectDetail
          initial={initial}
          otherProjects={otherProjects}
          sellers={sellers}
          canEdit={canEdit}
          canCreateCampaign={canCreateCampaign}
        />
      </main>
    </>
  );
}
