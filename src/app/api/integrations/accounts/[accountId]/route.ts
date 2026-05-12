import { z } from "zod";

import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";

const patchSchema = z.object({
  // null limpa atribuição; string seta um seller existente do user.
  responsibleSellerId: z.string().nullable(),
});

export async function PATCH(
  request: Request,
  ctx: RouteContext<"/api/integrations/accounts/[accountId]">,
) {
  const session = await auth();
  if (!session?.user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { accountId } = await ctx.params;
  const account = await prisma.integrationAccount.findUnique({
    where: { id: accountId },
    select: { id: true, userId: true },
  });
  if (!account || account.userId !== session.user.id) {
    return Response.json({ error: "Conta não encontrada." }, { status: 404 });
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

  // Quando setando seller, valida que pertence ao mesmo user e está ativo.
  if (parsed.data.responsibleSellerId !== null) {
    const seller = await prisma.seller.findUnique({
      where: { id: parsed.data.responsibleSellerId },
      select: { userId: true, active: true },
    });
    if (!seller || seller.userId !== session.user.id || !seller.active) {
      return Response.json({ error: "Vendedor inválido." }, { status: 400 });
    }
  }

  const updated = await prisma.integrationAccount.update({
    where: { id: account.id },
    data: { responsibleSellerId: parsed.data.responsibleSellerId },
    select: { id: true, responsibleSellerId: true },
  });

  return Response.json({ account: updated });
}

export async function DELETE(
  _request: Request,
  ctx: RouteContext<"/api/integrations/accounts/[accountId]">,
) {
  const session = await auth();
  if (!session?.user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { accountId } = await ctx.params;

  const account = await prisma.integrationAccount.findUnique({
    where: { id: accountId },
    select: { id: true, userId: true },
  });
  // Pretend it doesn't exist if the caller doesn't own it — don't leak existence.
  if (!account || account.userId !== session.user.id) {
    return Response.json({ error: "Conta não encontrada." }, { status: 404 });
  }

  await prisma.integrationAccount.delete({ where: { id: account.id } });

  return Response.json({ deleted: true });
}
