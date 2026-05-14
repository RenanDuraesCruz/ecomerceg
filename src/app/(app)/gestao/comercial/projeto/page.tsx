import Link from "next/link";
import { ArrowRight, PackagePlus, Sparkles } from "lucide-react";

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

type ProjectType = {
  title: string;
  description: string;
  href: string | null;
  icon: typeof PackagePlus;
};

const PROJECT_TYPES: ProjectType[] = [
  {
    title: "Produtos Novos",
    description:
      "Planejar o lançamento de produtos novos: pesquisa, cadastro e acompanhamento inicial.",
    href: "/gestao/comercial/projeto/produtos-novos",
    icon: PackagePlus,
  },
].sort((a, b) => a.title.localeCompare(b.title, "pt-BR"));

export default async function ProjetoPage() {
  const session = await auth();
  const user = session!.user;

  return (
    <>
      <AppTopbar
        title="Projeto"
        user={{ name: user.name, email: user.email }}
        backHref="/gestao/comercial"
        parents={[
          { label: "Gestão", href: "/gestao" },
          { label: "Comercial", href: "/gestao/comercial" },
        ]}
      />
      <main className="flex-1 space-y-6 p-6">
        <div className="space-y-1">
          <h2 className="text-lg font-semibold tracking-tight">
            Tipo de Projeto
          </h2>
          <p className="text-sm text-muted-foreground">
            Escolha o tipo de projeto que você quer começar.
          </p>
        </div>

        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {PROJECT_TYPES.map(({ title, description, href, icon: Icon }) => (
            <Card key={title}>
              <CardHeader>
                <Icon className="h-5 w-5 text-primary" />
                <CardTitle>{title}</CardTitle>
                <CardDescription>{description}</CardDescription>
              </CardHeader>
              <CardContent>
                {href ? (
                  <Button
                    variant="accent"
                    nativeButton={false}
                    render={<Link href={href} />}
                  >
                    Abrir
                    <ArrowRight className="ml-2 h-4 w-4" />
                  </Button>
                ) : (
                  <Button variant="accent" disabled>
                    Em breve
                  </Button>
                )}
              </CardContent>
            </Card>
          ))}

          <Card className="border-dashed">
            <CardHeader>
              <Sparkles className="h-5 w-5 text-muted-foreground" />
              <CardTitle className="text-muted-foreground">
                Mais opções em breve
              </CardTitle>
              <CardDescription>
                Outros tipos de projeto serão adicionados aqui.
              </CardDescription>
            </CardHeader>
          </Card>
        </div>
      </main>
    </>
  );
}
