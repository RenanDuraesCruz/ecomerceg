import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";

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
