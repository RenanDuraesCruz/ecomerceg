import { z } from "zod";

import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { requireSessionWith } from "@/lib/account-scope";

const patchSchema = z.object({
  name: z.string().min(1).max(80).optional(),
  active: z.boolean().optional(),
});

export async function PATCH(
  request: Request,
  ctx: RouteContext<"/api/sellers/[id]">,
) {
  const session = await auth();
  const guard = await requireSessionWith(session, "editar_vendedores");
  if (!guard.ok) return guard.response;

  const { id } = await ctx.params;

  const seller = await prisma.seller.findUnique({
    where: { id },
    select: { id: true, accountId: true },
  });
  if (!seller || seller.accountId !== guard.accountId) {
    return Response.json({ error: "Vendedor não encontrado." }, { status: 404 });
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

  const data: { name?: string; active?: boolean } = {};
  if (parsed.data.name !== undefined) data.name = parsed.data.name.trim();
  if (parsed.data.active !== undefined) data.active = parsed.data.active;
  if (Object.keys(data).length === 0) {
    return Response.json({ error: "Nada pra atualizar" }, { status: 400 });
  }

  try {
    const updated = await prisma.seller.update({
      where: { id },
      data,
      select: { id: true, name: true, active: true },
    });
    return Response.json({ seller: updated });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erro inesperado";
    if (message.includes("Unique") || message.includes("UNIQUE")) {
      return Response.json({ error: "Já existe um vendedor com esse nome." }, { status: 409 });
    }
    return Response.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(
  _request: Request,
  ctx: RouteContext<"/api/sellers/[id]">,
) {
  const session = await auth();
  const guard = await requireSessionWith(session, "editar_vendedores");
  if (!guard.ok) return guard.response;

  const { id } = await ctx.params;
  const seller = await prisma.seller.findUnique({
    where: { id },
    select: { id: true, accountId: true },
  });
  if (!seller || seller.accountId !== guard.accountId) {
    return Response.json({ error: "Vendedor não encontrado." }, { status: 404 });
  }

  // Soft-delete: marcado inativo. Campanhas existentes mantêm o link.
  await prisma.seller.update({
    where: { id },
    data: { active: false },
  });
  return Response.json({ deactivated: true });
}
