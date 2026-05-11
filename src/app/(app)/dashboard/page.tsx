import Link from "next/link";
import { ArrowRight, BarChart3, Layers, Users } from "lucide-react";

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

export default async function DashboardPage() {
  const session = await auth();
  const user = session!.user;

  return (
    <>
      <AppTopbar
        title="Dashboard"
        subtitle="Ferramentas analíticas"
        user={{ name: user.name, email: user.email }}
      />
      <main className="flex-1 space-y-8 p-6">
        <section className="space-y-3">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
            Criação
          </h2>
          <div className="grid gap-4 md:grid-cols-2">
            <Card>
              <CardHeader>
                <Layers className="h-5 w-5 text-primary" />
                <CardTitle className="mt-2 text-lg">Campanhas</CardTitle>
                <CardDescription>
                  Planeje produtos, atribua vendedores e acompanhe margem.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Button render={<Link href="/dashboard/campanhas" />}>
                  Abrir
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Button>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <Users className="h-5 w-5 text-primary" />
                <CardTitle className="mt-2 text-lg">Vendedores</CardTitle>
                <CardDescription>
                  Gerencie a equipe que trabalha nas campanhas.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Button variant="outline" render={<Link href="/dashboard/vendedores" />}>
                  Abrir
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Button>
              </CardContent>
            </Card>
          </div>
        </section>

        <section className="space-y-3">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
            Relatório
          </h2>
          <div className="grid gap-4 md:grid-cols-2">
            <Card>
              <CardHeader>
                <BarChart3 className="h-5 w-5 text-primary" />
                <CardTitle className="mt-2 text-lg">Análise de Vendas</CardTitle>
                <CardDescription>
                  Vendas brutas, unidades, conversão e comparativo de período em
                  um só lugar.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Button render={<Link href="/dashboard/anuncios" />}>
                  Abrir
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Button>
              </CardContent>
            </Card>
          </div>
        </section>
      </main>
    </>
  );
}
