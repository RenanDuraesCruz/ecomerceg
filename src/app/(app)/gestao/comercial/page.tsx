import Link from "next/link";
import { ArrowRight, FolderKanban, Layers, Users } from "lucide-react";

const NAV_CARDS = [
  {
    title: "Campanhas",
    description: "Conjunto estruturado e temporário de ações de um projeto.",
    href: "/gestao/comercial/campanhas",
    icon: Layers,
  },
  {
    title: "Projeto",
    description:
      "Esforço temporário, com início e fim definidos, realizado para criar um produto, serviço ou resultado exclusivo.",
    href: "/gestao/comercial/projeto",
    icon: FolderKanban,
  },
  {
    title: "Vendedores",
    description:
      "Gerencie a equipe que trabalha nas campanhas e em cada loja.",
    href: "/gestao/comercial/vendedores",
    icon: Users,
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

export default async function ComercialPage() {
  const session = await auth();
  const user = session!.user;

  return (
    <>
      <AppTopbar
        title="Comercial"
        user={{ name: user.name, email: user.email }}
        backHref="/gestao"
        parents={[{ label: "Gestão", href: "/gestao" }]}
      />
      <main className="flex-1 space-y-6 p-6">
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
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
