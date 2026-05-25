import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { auth } from "@/auth";
import { AppSidebar } from "@/components/app-sidebar";
import { AuthSessionProvider } from "@/components/session-provider";
import { prisma } from "@/lib/prisma";
import { isOwner, sessionHas } from "@/lib/permissions";

import { AccountIncompleteBlock } from "./account-incomplete-block";

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const user = session.user;
  const sessionForCheck = {
    role: user.role,
    permissions: user.permissions,
    linkedSellerId: user.linkedSellerId,
  };

  const visibility = {
    home: true,
    dashboard:
      sessionHas(sessionForCheck, "ver_dashboard_vendas") ||
      sessionHas(sessionForCheck, "ver_campanhas"),
    gestao:
      sessionHas(sessionForCheck, "ver_campanhas") ||
      sessionHas(sessionForCheck, "ver_projetos") ||
      sessionHas(sessionForCheck, "ver_vendedores"),
    integracoes: sessionHas(sessionForCheck, "ver_integracoes"),
    configuracoes: true,
  };

  // Gate de onboarding: se a Account ainda não tem dados obrigatórios
  // preenchidos, OWNER é forçado pra /configuracoes/conta; MEMBER vê block
  // screen. Sempre permitimos /configuracoes/conta e /api/auth pra não criar
  // loop. Layout (app) já cobre todas as rotas autenticadas.
  const account = await prisma.account.findUnique({
    where: { id: user.accountId },
    select: { onboardingCompletedAt: true, tradeName: true, name: true },
  });

  const headerList = await headers();
  const pathname = headerList.get("x-next-pathname") ?? headerList.get("x-pathname") ?? "";

  if (account && !account.onboardingCompletedAt) {
    const onContaPage =
      pathname === "/configuracoes/conta" ||
      pathname.startsWith("/configuracoes/conta");
    if (isOwner(user.role)) {
      if (!onContaPage) {
        redirect("/configuracoes/conta");
      }
    } else {
      // MEMBER: bloqueia tudo, mostra mensagem.
      return (
        <AuthSessionProvider>
          <AccountIncompleteBlock accountName={account.tradeName ?? account.name} />
        </AuthSessionProvider>
      );
    }
  }

  return (
    <AuthSessionProvider>
      <div className="flex min-h-screen">
        <AppSidebar visibility={visibility} />
        <div className="flex min-w-0 flex-1 flex-col">{children}</div>
      </div>
    </AuthSessionProvider>
  );
}
