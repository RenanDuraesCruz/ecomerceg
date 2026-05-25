import { redirect } from "next/navigation";

import { auth } from "@/auth";
import { AppSidebar } from "@/components/app-sidebar";
import { AuthSessionProvider } from "@/components/session-provider";
import { prisma } from "@/lib/prisma";
import { isOwner, sessionHas } from "@/lib/permissions";

import { AccountIncompleteBlock } from "./account-incomplete-block";
import { OwnerOnboardingGate } from "./onboarding-gate";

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

  const account = await prisma.account.findUnique({
    where: { id: user.accountId },
    select: { onboardingCompletedAt: true, tradeName: true, name: true },
  });
  const onboardingIncomplete = Boolean(account && !account.onboardingCompletedAt);

  // MEMBER em conta incompleta vê block screen — não há nada que ele possa
  // fazer (só o OWNER preenche). OWNER tem gate client-side que redireciona
  // pra /configuracoes/conta de qualquer outra rota.
  if (onboardingIncomplete && !isOwner(user.role)) {
    return (
      <AuthSessionProvider>
        <AccountIncompleteBlock
          accountName={account?.tradeName ?? account?.name ?? ""}
        />
      </AuthSessionProvider>
    );
  }

  return (
    <AuthSessionProvider>
      <OwnerOnboardingGate
        active={onboardingIncomplete && isOwner(user.role)}
      />
      <div className="flex min-h-screen">
        <AppSidebar visibility={visibility} />
        <div className="flex min-w-0 flex-1 flex-col">{children}</div>
      </div>
    </AuthSessionProvider>
  );
}
