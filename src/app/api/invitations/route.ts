import { randomBytes } from "node:crypto";
import { z } from "zod";

import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { requireSessionWith } from "@/lib/account-scope";
import {
  PERMISSION_KEYS,
  serializePermissions,
  type PermissionKey,
  type PermissionsMap,
} from "@/lib/permissions";

const INVITATION_TTL_DAYS = 14;

const postSchema = z.object({
  name: z.string().min(1).max(120),
  email: z.string().email().optional(),
  linkedSellerId: z.string().nullable().optional(),
  permissions: z.record(z.string(), z.boolean()).default({}),
});

function generateToken(): string {
  // 24 bytes ≈ 32 chars urlsafe — plenty pra link público.
  return randomBytes(24).toString("base64url");
}

export async function POST(request: Request) {
  const session = await auth();
  const guard = await requireSessionWith(session, "gerenciar_equipe");
  if (!guard.ok) return guard.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "JSON inválido" }, { status: 400 });
  }
  const parsed = postSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: "Parâmetros inválidos", issues: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const email = parsed.data.email?.toLowerCase().trim() || null;

  // Bloqueia convite pra email que já está usando o sistema (em qualquer Account).
  if (email) {
    const existing = await prisma.user.findUnique({ where: { email }, select: { id: true } });
    if (existing) {
      return Response.json(
        { error: "Já existe uma conta com esse email." },
        { status: 409 },
      );
    }
  }

  if (parsed.data.linkedSellerId) {
    const seller = await prisma.seller.findFirst({
      where: { id: parsed.data.linkedSellerId, accountId: guard.accountId },
      select: { id: true },
    });
    if (!seller) {
      return Response.json({ error: "Vendedor inválido" }, { status: 400 });
    }
  }

  // Sanitiza permissões — só keys válidas, descarta o resto.
  const sanitized: PermissionsMap = {};
  for (const key of PERMISSION_KEYS) {
    const v = parsed.data.permissions[key];
    if (typeof v === "boolean") sanitized[key as PermissionKey] = v;
  }

  const expiresAt = new Date();
  expiresAt.setDate(expiresAt.getDate() + INVITATION_TTL_DAYS);

  const invitation = await prisma.invitation.create({
    data: {
      accountId: guard.accountId,
      token: generateToken(),
      email,
      name: parsed.data.name.trim(),
      permissionsJson: serializePermissions(sanitized),
      linkedSellerId: parsed.data.linkedSellerId ?? null,
      expiresAt,
      createdByUserId: guard.userId,
    },
    select: {
      id: true,
      token: true,
      name: true,
      email: true,
      linkedSellerId: true,
      expiresAt: true,
      createdAt: true,
    },
  });

  // Constrói o link de aceite — usa NEXT_PUBLIC_APP_URL como base.
  const base = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") ?? "";
  const link = `${base}/convite/${invitation.token}`;

  return Response.json(
    {
      invitation: {
        ...invitation,
        expiresAt: invitation.expiresAt.toISOString(),
        createdAt: invitation.createdAt.toISOString(),
        link,
      },
    },
    { status: 201 },
  );
}
