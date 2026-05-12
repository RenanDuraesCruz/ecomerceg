import { auth } from "@/auth";
import { AppTopbar } from "@/components/app-topbar";
import { prisma } from "@/lib/prisma";
import { CampaignsAnalytics } from "./campaigns-analytics";

export const dynamic = "force-dynamic";

export default async function AnaliseDeCampanhasPage() {
  const session = await auth();
  const user = session!.user;

  const [campaigns, sellers] = await Promise.all([
    prisma.campaign.findMany({
      where: { userId: user.id },
      orderBy: { startDate: "desc" },
      include: {
        items: { select: { id: true } },
        sellers: {
          include: { seller: { select: { id: true, name: true, active: true } } },
        },
      },
    }),
    prisma.seller.findMany({
      where: { userId: user.id, active: true },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
  ]);

  return (
    <>
      <AppTopbar
        title="Análise de Campanhas"
        user={{ name: user.name, email: user.email }}
        backHref="/dashboard"
        parents={[{ label: "Dashboard", href: "/dashboard" }]}
      />
      <main className="flex-1 space-y-6 p-6">
        <CampaignsAnalytics
          initial={campaigns.map((c) => ({
            id: c.id,
            name: c.name,
            productFamily: c.productFamily,
            status: c.status,
            startDate: c.startDate.toISOString().slice(0, 10),
            endDate: c.endDate?.toISOString().slice(0, 10) ?? null,
            statusChangedAt: c.statusChangedAt.toISOString(),
            itemsCount: c.items.length,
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
