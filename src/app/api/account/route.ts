import { z } from "zod";

import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { requireSessionWith } from "@/lib/account-scope";
import { isOwner } from "@/lib/permissions";

// Conta organizacional: dados PJ + endereço + responsável + faturamento.
// Só OWNER edita (decisão: MEMBER nem ver pra evitar exposição de CPF/CNPJ).

const PROFILE_SELECT = {
  id: true,
  name: true,
  legalName: true,
  tradeName: true,
  cnpj: true,
  stateRegistration: true,
  companyEmail: true,
  companyPhone: true,
  website: true,
  addressZip: true,
  addressStreet: true,
  addressNumber: true,
  addressComplement: true,
  addressNeighborhood: true,
  addressCity: true,
  addressState: true,
  responsibleName: true,
  responsibleCpf: true,
  responsibleEmail: true,
  responsiblePhone: true,
  billingEmail: true,
  createdAt: true,
  updatedAt: true,
} as const;

export async function GET() {
  const session = await auth();
  const guard = await requireSessionWith(session);
  if (!guard.ok) return guard.response;
  if (!isOwner(guard.user.role)) {
    return Response.json({ error: "Apenas o dono da conta acessa." }, { status: 403 });
  }

  const account = await prisma.account.findUnique({
    where: { id: guard.accountId },
    select: PROFILE_SELECT,
  });
  if (!account) {
    return Response.json({ error: "Conta não encontrada." }, { status: 404 });
  }
  return Response.json({
    account: {
      ...account,
      createdAt: account.createdAt.toISOString(),
      updatedAt: account.updatedAt.toISOString(),
    },
  });
}

const patchSchema = z.object({
  name: z.string().min(1).max(120).optional(),
  legalName: z.string().max(200).nullable().optional(),
  tradeName: z.string().max(200).nullable().optional(),
  cnpj: z.string().max(20).nullable().optional(),
  stateRegistration: z.string().max(40).nullable().optional(),
  companyEmail: z.string().email().or(z.literal("")).nullable().optional(),
  companyPhone: z.string().max(40).nullable().optional(),
  website: z.string().max(200).nullable().optional(),
  addressZip: z.string().max(10).nullable().optional(),
  addressStreet: z.string().max(200).nullable().optional(),
  addressNumber: z.string().max(20).nullable().optional(),
  addressComplement: z.string().max(120).nullable().optional(),
  addressNeighborhood: z.string().max(120).nullable().optional(),
  addressCity: z.string().max(120).nullable().optional(),
  addressState: z.string().max(2).nullable().optional(),
  responsibleName: z.string().max(200).nullable().optional(),
  responsibleCpf: z.string().max(20).nullable().optional(),
  responsibleEmail: z.string().email().or(z.literal("")).nullable().optional(),
  responsiblePhone: z.string().max(40).nullable().optional(),
  billingEmail: z.string().email().or(z.literal("")).nullable().optional(),
});

export async function PATCH(request: Request) {
  const session = await auth();
  const guard = await requireSessionWith(session);
  if (!guard.ok) return guard.response;
  if (!isOwner(guard.user.role)) {
    return Response.json({ error: "Apenas o dono da conta edita." }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "JSON inválido" }, { status: 400 });
  }
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: "Dados inválidos", issues: parsed.error.flatten() },
      { status: 400 },
    );
  }

  // Normaliza strings vazias pra null (mantém DB limpo).
  const data: Record<string, string | null> = {};
  for (const [key, value] of Object.entries(parsed.data)) {
    if (value === undefined) continue;
    if (key === "name") {
      data[key] = (value as string).trim();
      continue;
    }
    if (value === null) {
      data[key] = null;
    } else {
      const trimmed = (value as string).trim();
      data[key] = trimmed === "" ? null : trimmed;
    }
  }

  const updated = await prisma.account.update({
    where: { id: guard.accountId },
    data,
    select: PROFILE_SELECT,
  });

  return Response.json({
    account: {
      ...updated,
      createdAt: updated.createdAt.toISOString(),
      updatedAt: updated.updatedAt.toISOString(),
    },
  });
}
