import type { NextAuthConfig } from "next-auth";

// Edge-safe config used by middleware. Do NOT import Prisma here.
// jwt/session callbacks live em src/auth.ts (full config) onde temos DB.
export const authConfig = {
  pages: {
    signIn: "/login",
  },
  providers: [],
  callbacks: {
    authorized({ auth, request }) {
      const { nextUrl } = request;
      const isLoggedIn = Boolean(auth?.user);
      const path = nextUrl.pathname;

      // Páginas públicas — sempre acessíveis. /convite/* fica aqui pra que
      // funcionário sem login consiga aceitar o convite.
      const isPublicPage =
        path === "/convite" || path.startsWith("/convite/");
      if (isPublicPage) return true;

      const isAuthPage = path.startsWith("/login") || path.startsWith("/signup");
      if (isAuthPage) {
        if (isLoggedIn) return Response.redirect(new URL("/", nextUrl));
        return true;
      }

      return isLoggedIn;
    },
  },
  session: { strategy: "jwt" },
} satisfies NextAuthConfig;
