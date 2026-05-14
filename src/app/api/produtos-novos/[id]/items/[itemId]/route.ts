import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";

const PROJECT_TYPE = "PRODUTOS_NOVOS";

export async function DELETE(
  _request: Request,
  ctx: RouteContext<"/api/produtos-novos/[id]/items/[itemId]">,
) {
  const session = await auth();
  if (!session?.user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id, itemId } = await ctx.params;
  const item = await prisma.projectItem.findUnique({
    where: { id: itemId },
    select: {
      id: true,
      projectId: true,
      project: { select: { userId: true, type: true } },
    },
  });
  if (
    !item ||
    item.projectId !== id ||
    item.project.userId !== session.user.id ||
    item.project.type !== PROJECT_TYPE
  ) {
    return Response.json({ error: "Item não encontrado." }, { status: 404 });
  }

  await prisma.projectItem.delete({ where: { id: itemId } });
  return Response.json({ deleted: true });
}
