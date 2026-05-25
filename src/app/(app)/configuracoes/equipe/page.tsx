import { redirect } from "next/navigation";

import { auth } from "@/auth";
import { AppTopbar } from "@/components/app-topbar";
import { prisma } from "@/lib/prisma";
import { parsePermissions, sessionHas } from "@/lib/permissions";

import { TeamClient } from "./team-client";

export const dynamic = "force-dynamic";

export default async function EquipePage() {
  const session = await auth();
  const user = session!.user;

  if (!sessionHas(
    { role: user.role, permissions: user.permissions, linkedSellerId: user.linkedSellerId },
    "ver_equipe",
  )) {
    redirect("/configuracoes");
  }

  const [members, invitations, sellers] = await Promise.all([
    prisma.user.findMany({
      where: { accountId: user.accountId },
      orderBy: [{ role: "asc" }, { createdAt: "asc" }],
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        permissionsJson: true,
        linkedSellerId: true,
        active: true,
        createdAt: true,
        linkedSeller: { select: { id: true, name: true, active: true } },
      },
    }),
    prisma.invitation.findMany({
      where: { accountId: user.accountId, acceptedAt: null },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        token: true,
        email: true,
        name: true,
        permissionsJson: true,
        linkedSellerId: true,
        expiresAt: true,
        createdAt: true,
        linkedSeller: { select: { id: true, name: true } },
        createdBy: { select: { name: true, email: true } },
      },
    }),
    prisma.seller.findMany({
      where: { accountId: user.accountId, active: true },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
  ]);

  const base = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") ?? "";

  return (
    <>
      <AppTopbar
        title="Equipe"
        subtitle="Convide funcionários e gerencie permissões."
        user={{ name: user.name, email: user.email }}
        backHref="/configuracoes"
        parents={[{ label: "Configurações", href: "/configuracoes" }]}
      />
      <main className="flex-1 space-y-6 p-6">
        <TeamClient
          canManage={sessionHas(
            { role: user.role, permissions: user.permissions, linkedSellerId: user.linkedSellerId },
            "gerenciar_equipe",
          )}
          currentUserId={user.id}
          baseUrl={base}
          members={members.map((m) => ({
            id: m.id,
            email: m.email,
            name: m.name,
            role: m.role as "OWNER" | "MEMBER",
            permissions: parsePermissions(m.permissionsJson),
            linkedSeller: m.linkedSeller,
            active: m.active,
            createdAt: m.createdAt.toISOString(),
          }))}
          invitations={invitations.map((inv) => ({
            id: inv.id,
            token: inv.token,
            email: inv.email,
            name: inv.name,
            permissions: parsePermissions(inv.permissionsJson),
            linkedSeller: inv.linkedSeller,
            expiresAt: inv.expiresAt.toISOString(),
            createdAt: inv.createdAt.toISOString(),
            createdByName: inv.createdBy.name ?? inv.createdBy.email,
          }))}
          sellers={sellers}
        />
      </main>
    </>
  );
}
