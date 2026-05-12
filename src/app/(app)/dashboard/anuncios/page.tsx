import { auth } from "@/auth";
import { AppTopbar } from "@/components/app-topbar";
import { prisma } from "@/lib/prisma";
import { AnaliseDashboard } from "./dashboard";

export const dynamic = "force-dynamic";

export default async function AnalisePage() {
  const session = await auth();
  const user = session!.user;

  const [accounts, campaigns, sellers] = await Promise.all([
    prisma.integrationAccount.findMany({
      where: { userId: user.id, status: "CONNECTED" },
      orderBy: [{ provider: "asc" }, { createdAt: "asc" }],
      select: { id: true, label: true, provider: true },
    }),
    prisma.campaign.findMany({
      where: { userId: user.id },
      orderBy: [{ status: "asc" }, { startDate: "desc" }],
      select: { id: true, name: true, status: true },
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
        title="Análise Geral de Anúncios"
        subtitle="Filtre por período, loja, vendedor, campanha e SKU"
        user={{ name: user.name, email: user.email }}
        backHref="/dashboard"
      />
      <main className="flex-1 space-y-6 p-6">
        <AnaliseDashboard
          accounts={accounts}
          campaigns={campaigns}
          sellers={sellers}
        />
      </main>
    </>
  );
}
