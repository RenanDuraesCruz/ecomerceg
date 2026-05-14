import Link from "next/link";
import { ArrowRight, BarChart3, Layers } from "lucide-react";

const NAV_CARDS = [
  {
    title: "Análise de Campanhas",
    description:
      "Performance por campanha: vendas realizadas, margem real vs planejada, conversão e top SKU.",
    href: "/dashboard/analise-de-campanhas",
    icon: Layers,
  },
  {
    title: "Análise Geral de Anúncios",
    description:
      "Vendas brutas, unidades, conversão e comparativo de período em um só lugar.",
    href: "/dashboard/analise-geral-de-anuncios",
    icon: BarChart3,
  },
].sort((a, b) => a.title.localeCompare(b.title, "pt-BR"));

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
          {NAV_CARDS.map(({ title, description, href, icon: Icon }) => (
            <Card key={href}>
              <CardHeader>
                <Icon className="h-5 w-5 text-primary" />
                <CardTitle>{title}</CardTitle>
                <CardDescription>{description}</CardDescription>
              </CardHeader>
              <CardContent>
                <Button
                  variant="accent"
                  nativeButton={false}
                  render={<Link href={href} />}
                >
                  Abrir
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      </main>
    </>
  );
}
