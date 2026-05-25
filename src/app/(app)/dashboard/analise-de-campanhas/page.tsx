import { redirect } from "next/navigation";

import { auth } from "@/auth";
import { AppTopbar } from "@/components/app-topbar";
import { prisma } from "@/lib/prisma";
import { isSellerRestricted } from "@/lib/account-scope";
import { sessionHas } from "@/lib/permissions";
import { CampaignsAnalytics } from "./campaigns-analytics";

export const dynamic = "force-dynamic";

export default async function AnaliseDeCampanhasPage() {
  const session = await auth();
  const user = session!.user;

  if (!sessionHas(
    { role: user.role, permissions: user.permissions, linkedSellerId: user.linkedSellerId },
    "ver_campanhas",
  )) {
    redirect("/");
  }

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
        ...(allowedCampaignIds ? { id: { in: allowedCampaignIds } } : {}),
      },
      orderBy: { startDate: "desc" },
      include: {
        items: { select: { id: true } },
        sellers: {
          include: { seller: { select: { id: true, name: true, active: true } } },
        },
        statusLogs: {
          orderBy: { enteredAt: "asc" },
          select: { status: true, enteredAt: true },
        },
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

  // Soma o tempo total que cada campanha passou em "revisao", olhando o log:
  // pra cada entry de status=revisao, o fim é a próxima transição (ou agora,
  // se ainda estiver em revisao). Cobre o caso de a campanha ter passado por
  // revisão múltiplas vezes (revisao → andamento → revisao → finalizada).
  function revisaoDurationDays(
    logs: { status: string; enteredAt: Date }[],
  ): number | null {
    let totalMs = 0;
    let hadRevisao = false;
    for (let i = 0; i < logs.length; i++) {
      if (logs[i].status !== "revisao") continue;
      hadRevisao = true;
      const end = logs[i + 1]?.enteredAt.getTime() ?? Date.now();
      totalMs += end - logs[i].enteredAt.getTime();
    }
    if (!hadRevisao) return null;
    return Math.max(0, Math.round(totalMs / 86_400_000));
  }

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
            revisaoDurationDays: revisaoDurationDays(c.statusLogs),
          }))}
          sellers={sellers}
        />
      </main>
    </>
  );
}
