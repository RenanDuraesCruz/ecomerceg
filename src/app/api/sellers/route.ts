import { z } from "zod";

import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { requireSessionWith } from "@/lib/account-scope";

export async function GET() {
  const session = await auth();
  const guard = await requireSessionWith(session, "ver_vendedores");
  if (!guard.ok) return guard.response;

  const sellers = await prisma.seller.findMany({
    where: { accountId: guard.accountId, active: true },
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
  const guard = await requireSessionWith(session, "editar_vendedores");
  if (!guard.ok) return guard.response;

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
  // colidir com a unique [accountId, name] sem perder histórico).
  const existing = await prisma.seller.findUnique({
    where: { accountId_name: { accountId: guard.accountId, name } },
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
    data: { accountId: guard.accountId, userId: guard.userId, name },
    select: { id: true, name: true, active: true },
  });
  return Response.json({ seller });
}
