import { z } from "zod";

import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { requireSessionWith } from "@/lib/account-scope";

const PROJECT_TYPE = "PRODUTOS_NOVOS";

const bodySchema = z.object({
  orderedIds: z.array(z.string().min(1)).min(1).max(1000),
});

export async function POST(
  request: Request,
  ctx: RouteContext<"/api/produtos-novos/[id]/items/reorder">,
) {
  const session = await auth();
  const guard = await requireSessionWith(session, "editar_projetos");
  if (!guard.ok) return guard.response;

  const { id } = await ctx.params;
  const existing = await prisma.project.findUnique({
    where: { id },
    select: { id: true, accountId: true, type: true },
  });
  if (
    !existing ||
    existing.accountId !== guard.accountId ||
    existing.type !== PROJECT_TYPE
  ) {
    return Response.json({ error: "Projeto não encontrado." }, { status: 404 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "JSON inválido" }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: "Parâmetros inválidos" }, { status: 400 });
  }

  // O payload precisa cobrir EXATAMENTE os items atuais do projeto — nem mais,
  // nem menos. Caso contrário, recusa pra evitar reorder com base em snapshot
  // stale (cliente fora de sync).
  const current = await prisma.projectItem.findMany({
    where: { projectId: id },
    select: { id: true },
  });
  const currentIds = new Set(current.map((i) => i.id));
  const payloadIds = new Set(parsed.data.orderedIds);
  if (payloadIds.size !== parsed.data.orderedIds.length) {
    return Response.json({ error: "IDs duplicados no payload." }, { status: 400 });
  }
  if (
    currentIds.size !== payloadIds.size ||
    [...currentIds].some((i) => !payloadIds.has(i))
  ) {
    return Response.json(
      { error: "Lista fora de sincronia — recarregue a página." },
      { status: 409 },
    );
  }

  // Espaça em múltiplos de 10 pra deixar gap pra inserts futuros sem renumerar.
  await prisma.$transaction(
    parsed.data.orderedIds.map((itemId, idx) =>
      prisma.projectItem.update({
        where: { id: itemId },
        data: { sortOrder: (idx + 1) * 10 },
      }),
    ),
  );

  return Response.json({ updated: parsed.data.orderedIds.length });
}
