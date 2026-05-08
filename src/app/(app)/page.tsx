import Link from "next/link";
import { ArrowRight, BarChart3, Plug } from "lucide-react";

import { auth } from "@/auth";
import { AppTopbar } from "@/components/app-topbar";
import { Button } from "@/components/ui/button";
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

        <div className="grid gap-4 md:grid-cols-2">
          <Card>
            <CardHeader>
              <Plug className="h-5 w-5 text-primary" />
              <CardTitle className="mt-2 text-lg">Integrações</CardTitle>
              <CardDescription>
                Conecte Mercado Livre, Shopee e Tiny ERP. Mais de uma conta por
                marketplace é suportado.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button render={<Link href="/integracoes" />}>
                Gerenciar integrações
                <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <BarChart3 className="h-5 w-5 text-primary" />
              <CardTitle className="mt-2 text-lg">Análise de Anúncios</CardTitle>
              <CardDescription>
                Vendas brutas, unidades, conversão e comparativo de período em
                um só dashboard.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button variant="outline" render={<Link href="/analise" />}>
                Abrir dashboard
                <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
            </CardContent>
          </Card>
        </div>
      </main>
    </>
  );
}
