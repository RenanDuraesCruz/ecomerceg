import { z } from "zod";

import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";

const PROJECT_TYPE = "PRODUTOS_NOVOS";

const createSchema = z.object({
  name: z.string().min(1).max(120),
});

export async function GET() {
  const session = await auth();
  if (!session?.user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const projects = await prisma.project.findMany({
    where: { userId: session.user.id, type: PROJECT_TYPE },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      name: true,
      status: true,
      statusChangedAt: true,
      parentProjectId: true,
      parent: { select: { name: true } },
      _count: { select: { items: true } },
    },
  });

  return Response.json({
    projects: projects.map((p) => ({
      id: p.id,
      name: p.name,
      status: p.status,
      statusChangedAt: p.statusChangedAt.toISOString(),
      itemsCount: p._count.items,
      parentProjectId: p.parentProjectId,
      parentName: p.parent?.name ?? null,
    })),
  });
}

export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "JSON inválido" }, { status: 400 });
  }
  const parsed = createSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: "Parâmetros inválidos" }, { status: 400 });
  }
  const name = parsed.data.name.trim();
  if (!name) {
    return Response.json({ error: "Nome obrigatório" }, { status: 400 });
  }

  try {
    const project = await prisma.project.create({
      data: {
        userId: session.user.id,
        type: PROJECT_TYPE,
        name,
        status: "em_aberto",
        statusLogs: { create: { status: "em_aberto" } },
      },
      select: { id: true },
    });
    return Response.json({ project: { id: project.id } });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erro inesperado";
    if (message.includes("Unique") || message.includes("UNIQUE")) {
      return Response.json(
        { error: "Já existe um projeto com esse nome." },
        { status: 409 },
      );
    }
    return Response.json({ error: message }, { status: 500 });
  }
}
