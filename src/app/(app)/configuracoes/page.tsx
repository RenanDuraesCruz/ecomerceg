import Link from "next/link";
import { ArrowRight, Home as HomeIcon, Sparkles } from "lucide-react";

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

type SettingsCard = {
  title: string;
  description: string;
  href: string | null;
  icon: typeof HomeIcon;
};

const SETTINGS_CARDS: SettingsCard[] = [
  {
    title: "Home",
    description:
      "Configurações da página inicial: o que aparece e como o calendário considera sábados e domingos.",
    href: "/configuracoes/home",
    icon: HomeIcon,
  },
].sort((a, b) => a.title.localeCompare(b.title, "pt-BR"));

export default async function ConfiguracoesPage() {
  const session = await auth();
  const user = session!.user;

  return (
    <>
      <AppTopbar
        title="Configurações"
        user={{ name: user.name, email: user.email }}
      />
      <main className="flex-1 space-y-6 p-6">
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {SETTINGS_CARDS.map(({ title, description, href, icon: Icon }) => (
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
                Mais configurações em breve
              </CardTitle>
              <CardDescription>
                Outras áreas (notificações, integrações, time) entram aqui.
              </CardDescription>
            </CardHeader>
          </Card>
        </div>
      </main>
    </>
  );
}
