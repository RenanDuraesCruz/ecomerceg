import { auth } from "@/auth";
import { AppTopbar } from "@/components/app-topbar";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { prisma } from "@/lib/prisma";

export default async function HomePage() {
  const session = await auth();
  const user = session!.user;

  const accountsCount = await prisma.integrationAccount.count({
    where: { userId: user.id, status: "CONNECTED" },
  });

  return (
    <>
      <AppTopbar
        title="Visão geral"
        subtitle="Resumo do seu EcomerceG+"
        user={{ name: user.name, email: user.email }}
      />
      <main className="flex-1 space-y-6 p-6">
        <Card>
          <CardHeader>
            <CardTitle>Olá, {user.name ?? user.email} 👋</CardTitle>
            <CardDescription>
              Configure suas integrações para começar a sincronizar vendas
              dos marketplaces.
            </CardDescription>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            Você tem <strong className="text-foreground">{accountsCount}</strong>{" "}
            {accountsCount === 1 ? "conta conectada" : "contas conectadas"}.
          </CardContent>
        </Card>
      </main>
    </>
  );
}
