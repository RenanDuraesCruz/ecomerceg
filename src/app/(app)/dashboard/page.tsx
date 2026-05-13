import Link from "next/link";
import { ArrowRight, BarChart3, Layers } from "lucide-react";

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
        user={{ name: user.name, email: user.email }}
      />
      <main className="flex-1 space-y-6 p-6">
        <div className="grid gap-4 md:grid-cols-2">
          <Card>
            <CardHeader>
              <BarChart3 className="h-5 w-5 text-primary" />
              <CardTitle>Análise Geral de Anúncios</CardTitle>
              <CardDescription>
                Vendas brutas, unidades, conversão e comparativo de período em
                um só lugar.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button
                variant="accent"
                nativeButton={false}
                render={<Link href="/dashboard/analise-geral-de-anuncios" />}
              >
                Abrir
                <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <Layers className="h-5 w-5 text-primary" />
              <CardTitle>Análise de Campanhas</CardTitle>
              <CardDescription>
                Performance por campanha: vendas realizadas, margem real vs
                planejada, conversão e top SKU.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button
                variant="accent"
                nativeButton={false}
                render={<Link href="/dashboard/analise-de-campanhas" />}
              >
                Abrir
                <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
            </CardContent>
          </Card>
        </div>
      </main>
    </>
  );
}
