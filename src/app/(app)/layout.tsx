import { redirect } from "next/navigation";

import { auth } from "@/auth";
import { AppSidebar } from "@/components/app-sidebar";
import { AuthSessionProvider } from "@/components/session-provider";
import { sessionHas } from "@/lib/permissions";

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
    // Dashboard hub mostra cards filtrados conforme permissão; basta ter alguma.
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

  return (
    <AuthSessionProvider>
      <div className="flex min-h-screen">
        <AppSidebar visibility={visibility} />
        <div className="flex min-w-0 flex-1 flex-col">{children}</div>
      </div>
    </AuthSessionProvider>
  );
}
