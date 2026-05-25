// Helpers compartilhados por todos os endpoints e Server Components pra
// escopar dados ao accountId do usuário logado e aplicar restrições de
// permissão (incluindo "restrito_ao_proprio_vendedor").

import type { Session } from "next-auth";
import { sessionHas, type PermissionKey } from "./permissions";

export type SessionUser = NonNullable<Session["user"]>;

// Garante que o session.user tem accountId. Falha defensivamente — não devia
// rolar pra usuários backfilled, mas previne queries cross-account em caso de
// JWT corrompido / migration esquecida.
export function requireAccountId(session: Session | null): {
  userId: string;
  accountId: string;
  user: SessionUser;
} | null {
  if (!session?.user) return null;
  const user = session.user;
  if (!user.id || !user.accountId) return null;
  return { userId: user.id, accountId: user.accountId, user };
}

// Conveniência pra endpoints REST: lê session, valida accountId, valida
// permissão. Retorna a Response 401/403 já formada, ou os campos extraídos.
export async function requireSessionWith(
  session: Session | null,
  permission?: PermissionKey,
): Promise<
  | { ok: true; userId: string; accountId: string; user: SessionUser }
  | { ok: false; response: Response }
> {
  const auth = requireAccountId(session);
  if (!auth) {
    return {
      ok: false,
      response: Response.json({ error: "Unauthorized" }, { status: 401 }),
    };
  }
  if (permission) {
    const allowed = sessionHas(
      {
        role: auth.user.role,
        permissions: auth.user.permissions,
        linkedSellerId: auth.user.linkedSellerId,
      },
      permission,
    );
    if (!allowed) {
      return {
        ok: false,
        response: Response.json(
          { error: "Permissão negada", permission },
          { status: 403 },
        ),
      };
    }
  }
  return { ok: true, ...auth };
}

// Retorna IDs de campanhas que o usuário pode ver. Quando
// `restrito_ao_proprio_vendedor=true`, filtra apenas campanhas onde o
// linkedSellerId do user está na tabela CampaignSeller. Sem a flag, retorna
// `null` (sinaliza "sem restrição"; chamador deve aplicar só accountId).
//
// Use com Prisma assim:
//   const sellerFilter = await sellerScopeCampaignIds(session, prisma);
//   const where = { accountId, ...(sellerFilter ? { id: { in: sellerFilter } } : {}) };
export async function sellerScopeCampaignIds(
  user: SessionUser,
  prisma: {
    campaignSeller: {
      findMany: (args: {
        where: { sellerId: string };
        select: { campaignId: true };
      }) => Promise<Array<{ campaignId: string }>>;
    };
  },
): Promise<string[] | null> {
  const restricted =
    user.role !== "OWNER" &&
    user.permissions?.restrito_ao_proprio_vendedor === true;
  if (!restricted) return null;
  if (!user.linkedSellerId) return []; // fail-safe: sem seller vinculado, não vê nada
  const rows = await prisma.campaignSeller.findMany({
    where: { sellerId: user.linkedSellerId },
    select: { campaignId: true },
  });
  return rows.map((r) => r.campaignId);
}

// Conveniência: o usuário está restrito ao próprio vendedor?
export function isSellerRestricted(user: SessionUser): boolean {
  return (
    user.role !== "OWNER" &&
    user.permissions?.restrito_ao_proprio_vendedor === true
  );
}
