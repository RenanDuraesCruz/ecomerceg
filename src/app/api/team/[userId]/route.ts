import { z } from "zod";

import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { requireSessionWith } from "@/lib/account-scope";
import {
  PERMISSION_KEYS,
  parsePermissions,
  serializePermissions,
  type PermissionKey,
  type PermissionsMap,
} from "@/lib/permissions";

const patchSchema = z.object({
  name: z.string().min(1).max(120).optional(),
  active: z.boolean().optional(),
  linkedSellerId: z.string().nullable().optional(),
  permissions: z.record(z.string(), z.boolean()).optional(),
});

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ userId: string }> },
) {
  const session = await auth();
  const guard = await requireSessionWith(session, "gerenciar_equipe");
  if (!guard.ok) return guard.response;

  const { userId } = await params;

  // OWNER pode editar qualquer MEMBER. Ninguém pode editar OWNER (incluindo
  // ele mesmo via /equipe — pra mudar próprios dados existe /configuracoes).
  const target = await prisma.user.findFirst({
    where: { id: userId, accountId: guard.accountId },
    select: { id: true, role: true, permissionsJson: true, linkedSellerId: true },
  });
  if (!target) {
    return Response.json({ error: "Funcionário não encontrado" }, { status: 404 });
  }
  if (target.role === "OWNER") {
    return Response.json({ error: "Não dá pra editar o dono pela /equipe" }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "JSON inválido" }, { status: 400 });
  }
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: "Parâmetros inválidos" }, { status: 400 });
  }

  // Valida que linkedSellerId, se vier, é da mesma Account.
  if (parsed.data.linkedSellerId) {
    const seller = await prisma.seller.findFirst({
      where: { id: parsed.data.linkedSellerId, accountId: guard.accountId },
      select: { id: true },
    });
    if (!seller) {
      return Response.json({ error: "Vendedor inválido" }, { status: 400 });
    }
  }

  // Sanitiza o map de permissões (só keys válidas).
  let permissionsJson: string | undefined;
  if (parsed.data.permissions) {
    const sanitized: PermissionsMap = {};
    for (const key of PERMISSION_KEYS) {
      const v = parsed.data.permissions[key];
      if (typeof v === "boolean") sanitized[key as PermissionKey] = v;
    }
    permissionsJson = serializePermissions(sanitized);
  }

  const updated = await prisma.user.update({
    where: { id: userId },
    data: {
      name: parsed.data.name,
      active: parsed.data.active,
      linkedSellerId: parsed.data.linkedSellerId,
      permissionsJson,
    },
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      permissionsJson: true,
      linkedSellerId: true,
      active: true,
    },
  });

  return Response.json({
    member: {
      ...updated,
      permissions: parsePermissions(updated.permissionsJson),
    },
  });
}
