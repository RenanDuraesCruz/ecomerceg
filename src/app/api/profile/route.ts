import bcrypt from "bcryptjs";
import { z } from "zod";

import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";

const patchSchema = z
  .object({
    name: z.string().min(2).max(80).optional(),
    email: z.string().email().optional(),
    currentPassword: z.string().min(1).optional(),
    newPassword: z.string().min(6).max(200).optional(),
  })
  .refine(
    (data) =>
      data.name !== undefined ||
      data.email !== undefined ||
      data.newPassword !== undefined,
    { message: "Nada pra atualizar." },
  );

export async function PATCH(request: Request) {
  const session = await auth();
  if (!session?.user?.id) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "JSON inválido" }, { status: 400 });
  }
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: "Parâmetros inválidos." }, { status: 400 });
  }

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { id: true, email: true, name: true, passwordHash: true },
  });
  if (!user) {
    return Response.json({ error: "Usuário não encontrado." }, { status: 404 });
  }

  const newEmail = parsed.data.email?.toLowerCase().trim();
  const wantsEmailChange = newEmail !== undefined && newEmail !== user.email;
  const wantsPasswordChange = parsed.data.newPassword !== undefined;

  // Mudança de email ou senha exige senha atual.
  if ((wantsEmailChange || wantsPasswordChange) && !parsed.data.currentPassword) {
    return Response.json(
      { error: "Senha atual é obrigatória pra mudar email ou senha." },
      { status: 400 },
    );
  }

  if (wantsEmailChange || wantsPasswordChange) {
    const ok = await bcrypt.compare(
      parsed.data.currentPassword!,
      user.passwordHash,
    );
    if (!ok) {
      return Response.json({ error: "Senha atual incorreta." }, { status: 401 });
    }
  }

  if (wantsEmailChange) {
    const collision = await prisma.user.findUnique({
      where: { email: newEmail! },
      select: { id: true },
    });
    if (collision && collision.id !== user.id) {
      return Response.json(
        { error: "Já existe uma conta com esse email." },
        { status: 409 },
      );
    }
  }

  const data: { name?: string; email?: string; passwordHash?: string } = {};
  if (parsed.data.name !== undefined) data.name = parsed.data.name.trim();
  if (wantsEmailChange) data.email = newEmail!;
  if (wantsPasswordChange) {
    data.passwordHash = await bcrypt.hash(parsed.data.newPassword!, 10);
  }

  const updated = await prisma.user.update({
    where: { id: user.id },
    data,
    select: { id: true, name: true, email: true },
  });

  return Response.json({ user: updated });
}
