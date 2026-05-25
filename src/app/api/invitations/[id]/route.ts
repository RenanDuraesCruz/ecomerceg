import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { requireSessionWith } from "@/lib/account-scope";

// Cancela um convite ainda não aceito.
export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth();
  const guard = await requireSessionWith(session, "gerenciar_equipe");
  if (!guard.ok) return guard.response;

  const { id } = await params;
  const invitation = await prisma.invitation.findFirst({
    where: { id, accountId: guard.accountId },
    select: { id: true, acceptedAt: true },
  });
  if (!invitation) {
    return Response.json({ error: "Convite não encontrado" }, { status: 404 });
  }
  if (invitation.acceptedAt) {
    return Response.json(
      { error: "Esse convite já foi aceito — não dá pra cancelar." },
      { status: 400 },
    );
  }

  await prisma.invitation.delete({ where: { id } });
  return Response.json({ ok: true });
}
