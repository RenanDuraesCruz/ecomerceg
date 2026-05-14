import Link from "next/link";
import { ArrowRight, Plug } from "lucide-react";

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
          <CardContent className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
            <span>
              Você tem{" "}
              <strong className="text-foreground">{accountsCount}</strong>{" "}
              {accountsCount === 1 ? "conta conectada" : "contas conectadas"}.
            </span>
            <Button
              variant="accent"
              size="sm"
              nativeButton={false}
              render={<Link href="/integracoes" />}
            >
              <Plug className="mr-2 h-4 w-4" />
              {accountsCount === 0
                ? "Configurar integrações"
                : "Gerenciar integrações"}
              <ArrowRight className="ml-2 h-4 w-4" />
            </Button>
          </CardContent>
        </Card>
      </main>
    </>
  );
}
