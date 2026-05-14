import { auth } from "@/auth";
import { AppTopbar } from "@/components/app-topbar";
import { prisma } from "@/lib/prisma";
import { ProjectsList } from "./projects-list";

export const dynamic = "force-dynamic";

export default async function ProdutosNovosPage() {
  const session = await auth();
  const user = session!.user;

  const projects = await prisma.project.findMany({
    where: { userId: user.id, type: "PRODUTOS_NOVOS" },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      name: true,
      status: true,
      statusChangedAt: true,
      parentProjectId: true,
      parent: { select: { name: true } },
      _count: { select: { items: true } },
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
          initial={projects.map((p) => ({
            id: p.id,
            name: p.name,
            status: p.status,
            statusChangedAt: p.statusChangedAt.toISOString(),
            itemsCount: p._count.items,
            parentProjectId: p.parentProjectId,
            parentName: p.parent?.name ?? null,
          }))}
        />
      </main>
    </>
  );
}
