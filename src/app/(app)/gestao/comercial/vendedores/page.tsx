import { auth } from "@/auth";
import { AppTopbar } from "@/components/app-topbar";
import { prisma } from "@/lib/prisma";
import { SellersTable } from "./sellers-table";

export const dynamic = "force-dynamic";

export default async function VendedoresPage() {
  const session = await auth();
  const user = session!.user;

  const sellers = await prisma.seller.findMany({
    where: { userId: user.id, active: true },
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      active: true,
      _count: { select: { campaigns: true, responsibleFor: true } },
    },
  });

  return (
    <>
      <AppTopbar
        title="Vendedores"
        user={{ name: user.name, email: user.email }}
        backHref="/gestao/comercial"
        parents={[
          { label: "Gestão", href: "/gestao" },
          { label: "Comercial", href: "/gestao/comercial" },
        ]}
      />
      <main className="flex-1 space-y-6 p-6">
        <SellersTable
          initial={sellers.map((s) => ({
            id: s.id,
            name: s.name,
            campaignsCount: s._count.campaigns,
            accountsCount: s._count.responsibleFor,
          }))}
        />
      </main>
    </>
  );
}
