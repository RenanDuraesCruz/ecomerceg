import { auth } from "@/auth";
import { AppTopbar } from "@/components/app-topbar";
import { prisma } from "@/lib/prisma";
import { AnaliseDashboard } from "./dashboard";

export const dynamic = "force-dynamic";

export default async function AnalisePage() {
  const session = await auth();
  const user = session!.user;

  const accounts = await prisma.integrationAccount.findMany({
    where: { userId: user.id, status: "CONNECTED" },
    orderBy: [{ provider: "asc" }, { createdAt: "asc" }],
    select: { id: true, label: true, provider: true },
  });

  return (
    <>
      <AppTopbar
        title="Análise de Anúncios"
        subtitle="Filtre por período, loja e SKU"
        user={{ name: user.name, email: user.email }}
      />
      <main className="flex-1 space-y-6 p-6">
        <AnaliseDashboard accounts={accounts} />
      </main>
    </>
  );
}
