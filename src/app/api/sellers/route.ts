import { z } from "zod";

import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const session = await auth();
  if (!session?.user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const sellers = await prisma.seller.findMany({
    where: { userId: session.user.id, active: true },
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      active: true,
      _count: { select: { campaigns: true, responsibleFor: true } },
    },
  });
  return Response.json({ sellers });
}

const createSchema = z.object({
  name: z.string().min(1).max(80),
});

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

  // Reativa se um seller inativo com mesmo nome já existir (evita
  // colidir com a unique [userId, name] sem perder histórico).
  const existing = await prisma.seller.findUnique({
    where: { userId_name: { userId: session.user.id, name } },
    select: { id: true, active: true },
  });
  if (existing) {
    if (existing.active) {
      return Response.json({ error: "Já existe um vendedor com esse nome." }, { status: 409 });
    }
    const reactivated = await prisma.seller.update({
      where: { id: existing.id },
      data: { active: true },
      select: { id: true, name: true, active: true },
    });
    return Response.json({ seller: reactivated });
  }

  const seller = await prisma.seller.create({
    data: { userId: session.user.id, name },
    select: { id: true, name: true, active: true },
  });
  return Response.json({ seller });
}
