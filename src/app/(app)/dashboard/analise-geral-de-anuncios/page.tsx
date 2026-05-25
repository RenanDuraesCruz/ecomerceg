import { redirect } from "next/navigation";

import { auth } from "@/auth";
import { AppTopbar } from "@/components/app-topbar";
import { prisma } from "@/lib/prisma";
import { isSellerRestricted } from "@/lib/account-scope";
import { MARKETPLACE_PROVIDERS } from "@/lib/integrations";
import { sessionHas } from "@/lib/permissions";
import { AnaliseDashboard } from "./dashboard";

export const dynamic = "force-dynamic";

export default async function AnalisePage() {
  const session = await auth();
  const user = session!.user;

  if (!sessionHas(
    { role: user.role, permissions: user.permissions, linkedSellerId: user.linkedSellerId },
    "ver_dashboard_vendas",
  )) {
    redirect("/");
  }

  // Quando restrito ao próprio vendedor, lista de campanhas e accounts filtra
  // por isso. Sellers continua igual (só mostra o próprio na UI).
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

  const [accounts, campaigns, sellers] = await Promise.all([
    prisma.integrationAccount.findMany({
      where: {
        accountId: user.accountId,
        status: "CONNECTED",
        // ERPs (Tiny) não são canais de venda — não viram filtro de "Loja".
        provider: { in: Array.from(MARKETPLACE_PROVIDERS) },
        ...(restricted && user.linkedSellerId
          ? { responsibleSellerId: user.linkedSellerId }
          : {}),
      },
      orderBy: [{ provider: "asc" }, { createdAt: "asc" }],
      select: { id: true, label: true, provider: true },
    }),
    prisma.campaign.findMany({
      where: {
        accountId: user.accountId,
        ...(allowedCampaignIds ? { id: { in: allowedCampaignIds } } : {}),
      },
      orderBy: [{ status: "asc" }, { startDate: "desc" }],
      select: { id: true, name: true, status: true },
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
        title="Análise Geral de Anúncios"
        user={{ name: user.name, email: user.email }}
        backHref="/dashboard"
        parents={[{ label: "Dashboard", href: "/dashboard" }]}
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
