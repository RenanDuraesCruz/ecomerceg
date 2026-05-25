import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { z } from "zod";

import { authConfig } from "./auth.config";
import { prisma } from "./lib/prisma";
import { parsePermissions, type PermissionsMap } from "./lib/permissions";

const credentialsSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
});

// Carrega os campos de autorização (accountId/role/permissions/linkedSellerId/
// active) do DB pra um userId. Centralizado pra usar em authorize() e na
// re-hidratação via session.update().
async function loadAuthFields(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      name: true,
      accountId: true,
      role: true,
      permissionsJson: true,
      linkedSellerId: true,
      active: true,
    },
  });
  if (!user) return null;
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    accountId: user.accountId,
    role: (user.role === "MEMBER" ? "MEMBER" : "OWNER") as "OWNER" | "MEMBER",
    permissions: parsePermissions(user.permissionsJson),
    linkedSellerId: user.linkedSellerId,
    active: user.active,
  };
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  callbacks: {
    ...authConfig.callbacks,
    async jwt({ token, user, trigger, session }) {
      // Login inicial — `user` é o retorno de authorize().
      if (user) {
        const u = user as {
          id: string;
          email?: string | null;
          name?: string | null;
          accountId?: string;
          role?: "OWNER" | "MEMBER";
          permissions?: PermissionsMap;
          linkedSellerId?: string | null;
          active?: boolean;
        };
        token.id = u.id;
        if (u.email !== undefined) token.email = u.email ?? undefined;
        if (u.name !== undefined) token.name = u.name ?? undefined;
        if (u.accountId !== undefined) token.accountId = u.accountId;
        if (u.role !== undefined) token.role = u.role;
        if (u.permissions !== undefined) token.permissions = u.permissions;
        if (u.linkedSellerId !== undefined) token.linkedSellerId = u.linkedSellerId;
        if (u.active !== undefined) token.active = u.active;
      }

      // session.update() do client dispara trigger="update". Recarrega TUDO do
      // DB — usado quando funcionário entra na conta ou OWNER mexe nas próprias
      // permissões. Não propaga pra outros usuários (cada um precisa re-logar).
      //
      // Adicional: token legado (pré multi-tenancy) que tem `id` mas não tem
      // `accountId` recebe migration in-flight — recarrega do DB pra evitar
      // forçar logout. Roda 1x por sessão.
      const needsHydrate =
        trigger === "update" || (token.id && !token.accountId);
      if (needsHydrate && token.id) {
        const fresh = await loadAuthFields(token.id as string);
        if (fresh) {
          token.email = fresh.email ?? undefined;
          token.name = fresh.name ?? undefined;
          token.accountId = fresh.accountId ?? undefined;
          token.role = fresh.role;
          token.permissions = fresh.permissions;
          token.linkedSellerId = fresh.linkedSellerId;
          token.active = fresh.active;
        }
        // Permite sobrescrever name/email diretamente sem ir ao DB.
        const s = session as { user?: { name?: string; email?: string } } | undefined;
        if (s?.user?.name !== undefined) token.name = s.user.name;
        if (s?.user?.email !== undefined) token.email = s.user.email;
      }

      return token;
    },
    session({ session, token }) {
      if (token?.id && session.user) {
        session.user.id = token.id as string;
        session.user.accountId = (token.accountId as string) ?? "";
        session.user.role = (token.role as "OWNER" | "MEMBER") ?? "OWNER";
        session.user.permissions = (token.permissions as PermissionsMap) ?? {};
        session.user.linkedSellerId = (token.linkedSellerId as string | null) ?? null;
        session.user.active = token.active !== false;
      }
      if (token?.name !== undefined && session.user) {
        session.user.name = token.name as string | null;
      }
      if (token?.email !== undefined && session.user) {
        session.user.email = token.email as string;
      }
      return session;
    },
  },
  providers: [
    Credentials({
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Senha", type: "password" },
      },
      async authorize(raw) {
        const parsed = credentialsSchema.safeParse(raw);
        if (!parsed.success) return null;

        const user = await prisma.user.findUnique({
          where: { email: parsed.data.email.toLowerCase() },
        });
        if (!user) return null;
        if (!user.active) return null;

        const ok = await bcrypt.compare(parsed.data.password, user.passwordHash);
        if (!ok) return null;

        const auth = await loadAuthFields(user.id);
        if (!auth) return null;

        return {
          id: auth.id,
          email: auth.email,
          name: auth.name ?? auth.email,
          accountId: auth.accountId,
          role: auth.role,
          permissions: auth.permissions,
          linkedSellerId: auth.linkedSellerId,
          active: auth.active,
        };
      },
    }),
  ],
});
