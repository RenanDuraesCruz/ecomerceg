import { z } from "zod";

import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { requireSessionWith } from "@/lib/account-scope";
import { isOwner } from "@/lib/permissions";
import {
  isAccountOnboardingComplete,
  REQUIRED_ACCOUNT_FIELDS,
  type AccountRequiredShape,
} from "@/lib/account-onboarding";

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
  onboardingCompletedAt: true,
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
      onboardingCompletedAt: account.onboardingCompletedAt?.toISOString() ?? null,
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

  const existing = await prisma.account.findUnique({
    where: { id: guard.accountId },
    select: PROFILE_SELECT,
  });
  if (!existing) {
    return Response.json({ error: "Conta não encontrada." }, { status: 404 });
  }

  // CNPJ é write-once. Uma vez gravado, só o suporte (não implementado ainda)
  // pode alterar — UI deixa readonly mas validamos aqui também por defesa.
  const existingCnpj = existing.cnpj?.trim();
  if (parsed.data.cnpj !== undefined && existingCnpj) {
    const incoming = (parsed.data.cnpj ?? "").trim();
    if (incoming !== existingCnpj) {
      return Response.json(
        {
          error: "CNPJ não pode ser alterado. Entre em contato com o suporte.",
          field: "cnpj",
        },
        { status: 400 },
      );
    }
  }

  // Normaliza strings vazias pra null (mantém DB limpo). Pula CNPJ se já
  // tinha valor (write-once).
  const data: Record<string, string | null> = {};
  for (const [key, value] of Object.entries(parsed.data)) {
    if (value === undefined) continue;
    if (key === "cnpj" && existingCnpj) continue; // ignora tentativa de alterar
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

  // Computa onboardingCompletedAt baseado em (existing + diff). Se ficar
  // completo agora pela 1ª vez, marca; se ficar incompleto, desmarca.
  const merged: AccountRequiredShape = {} as AccountRequiredShape;
  for (const key of REQUIRED_ACCOUNT_FIELDS) {
    const newValue =
      key in data ? data[key] : (existing[key] as string | null);
    merged[key] = newValue ?? null;
  }
  const complete = isAccountOnboardingComplete(merged);
  const onboardingPatch: { onboardingCompletedAt?: Date | null } = {};
  if (complete && !existing.onboardingCompletedAt) {
    onboardingPatch.onboardingCompletedAt = new Date();
  } else if (!complete && existing.onboardingCompletedAt) {
    onboardingPatch.onboardingCompletedAt = null;
  }

  const updated = await prisma.account.update({
    where: { id: guard.accountId },
    data: { ...data, ...onboardingPatch },
    select: PROFILE_SELECT,
  });

  return Response.json({
    account: {
      ...updated,
      onboardingCompletedAt: updated.onboardingCompletedAt?.toISOString() ?? null,
      createdAt: updated.createdAt.toISOString(),
      updatedAt: updated.updatedAt.toISOString(),
    },
  });
}
