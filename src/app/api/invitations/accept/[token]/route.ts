import bcrypt from "bcryptjs";
import { z } from "zod";

import { prisma } from "@/lib/prisma";
import { parsePermissions } from "@/lib/permissions";

// GET — valida o token, retorna nome do convite, nome da Account, expiração.
// Público (sem auth).
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;
  const invitation = await prisma.invitation.findUnique({
    where: { token },
    select: {
      id: true,
      name: true,
      email: true,
      permissionsJson: true,
      linkedSellerId: true,
      expiresAt: true,
      acceptedAt: true,
      account: { select: { name: true } },
      linkedSeller: { select: { id: true, name: true } },
    },
  });
  if (!invitation) {
    return Response.json({ error: "Convite inválido" }, { status: 404 });
  }
  if (invitation.acceptedAt) {
    return Response.json({ error: "Esse convite já foi aceito" }, { status: 410 });
  }
  if (invitation.expiresAt < new Date()) {
    return Response.json({ error: "Convite expirado" }, { status: 410 });
  }

  return Response.json({
    invitation: {
      name: invitation.name,
      email: invitation.email,
      accountName: invitation.account.name,
      linkedSeller: invitation.linkedSeller,
      permissions: parsePermissions(invitation.permissionsJson),
      expiresAt: invitation.expiresAt.toISOString(),
    },
  });
}

const acceptSchema = z.object({
  email: z.string().email(),
  name: z.string().min(2).max(120).optional(),
  password: z.string().min(6).max(200),
});

// POST — aceita o convite: cria User MEMBER com a senha e marca a Invitation
// como aceita. Falha se o token estiver expirado/aceito/inexistente ou se o
// email já está em uso.
export async function POST(
  request: Request,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "JSON inválido" }, { status: 400 });
  }
  const parsed = acceptSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: "Dados inválidos", issues: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const email = parsed.data.email.toLowerCase().trim();

  const invitation = await prisma.invitation.findUnique({
    where: { token },
    select: {
      id: true,
      accountId: true,
      email: true,
      name: true,
      permissionsJson: true,
      linkedSellerId: true,
      expiresAt: true,
      acceptedAt: true,
    },
  });
  if (!invitation) {
    return Response.json({ error: "Convite inválido" }, { status: 404 });
  }
  if (invitation.acceptedAt) {
    return Response.json({ error: "Esse convite já foi aceito" }, { status: 410 });
  }
  if (invitation.expiresAt < new Date()) {
    return Response.json({ error: "Convite expirado" }, { status: 410 });
  }
  // Se o OWNER fixou um email no convite, exige que bata. Sem fixed email,
  // qualquer email novo serve.
  if (invitation.email && invitation.email.toLowerCase() !== email) {
    return Response.json(
      { error: "Esse convite é para outro endereço de email." },
      { status: 400 },
    );
  }

  const existing = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (existing) {
    return Response.json(
      { error: "Já existe uma conta com esse email — faça login normalmente." },
      { status: 409 },
    );
  }

  const passwordHash = await bcrypt.hash(parsed.data.password, 10);
  const finalName = parsed.data.name?.trim() || invitation.name || email;

  const user = await prisma.$transaction(async (tx) => {
    const created = await tx.user.create({
      data: {
        email,
        name: finalName,
        passwordHash,
        accountId: invitation.accountId,
        role: "MEMBER",
        permissionsJson: invitation.permissionsJson,
        linkedSellerId: invitation.linkedSellerId,
        active: true,
      },
      select: { id: true, email: true, name: true },
    });
    await tx.invitation.update({
      where: { id: invitation.id },
      data: { acceptedAt: new Date(), acceptedUserId: created.id },
    });
    return created;
  });

  return Response.json({ user }, { status: 201 });
}
