import NextAuth from "next-auth";
import { NextResponse } from "next/server";

import { authConfig } from "@/auth.config";

// NextAuth processa `authorized` callback (redirects de login). Aqui só
// propagamos o pathname pelos headers do request — Server Components (ex.:
// `(app)/layout.tsx`) usam pra detectar se já estão na página de conta e
// evitar loop de redirect no gate de onboarding.
const { auth } = NextAuth(authConfig);

export default auth((req) => {
  const headers = new Headers(req.headers);
  headers.set("x-pathname", req.nextUrl.pathname);
  return NextResponse.next({ request: { headers } });
});

export const config = {
  // Skip Next.js internals, static assets and the auth API.
  matcher: ["/((?!api/auth|_next/static|_next/image|favicon.ico|.*\\..*).*)"],
};
