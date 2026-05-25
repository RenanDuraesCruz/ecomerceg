import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { requireSessionWith } from "@/lib/account-scope";
import { parsePermissions } from "@/lib/permissions";

export async function GET() {
  const session = await auth();
  const guard = await requireSessionWith(session, "ver_equipe");
  if (!guard.ok) return guard.response;

  const [members, invitations] = await Promise.all([
    prisma.user.findMany({
      where: { accountId: guard.accountId },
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
      where: { accountId: guard.accountId, acceptedAt: null },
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
        createdBy: { select: { name: true, email: true } },
        linkedSeller: { select: { id: true, name: true, active: true } },
      },
    }),
  ]);

  return Response.json({
    members: members.map((m) => ({
      id: m.id,
      email: m.email,
      name: m.name,
      role: m.role,
      permissions: parsePermissions(m.permissionsJson),
      linkedSeller: m.linkedSeller,
      active: m.active,
      createdAt: m.createdAt.toISOString(),
      isMe: m.id === guard.userId,
    })),
    invitations: invitations.map((inv) => ({
      id: inv.id,
      token: inv.token,
      email: inv.email,
      name: inv.name,
      permissions: parsePermissions(inv.permissionsJson),
      linkedSeller: inv.linkedSeller,
      expiresAt: inv.expiresAt.toISOString(),
      createdAt: inv.createdAt.toISOString(),
      createdBy: inv.createdBy,
      expired: inv.expiresAt < new Date(),
    })),
  });
}
