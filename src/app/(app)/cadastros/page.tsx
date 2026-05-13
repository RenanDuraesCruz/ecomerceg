import Link from "next/link";
import { ArrowRight, Layers, Users } from "lucide-react";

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

export default async function CadastrosPage() {
  const session = await auth();
  const user = session!.user;

  return (
    <>
      <AppTopbar
        title="Cadastros"
        user={{ name: user.name, email: user.email }}
      />
      <main className="flex-1 space-y-6 p-6">
        <div className="grid gap-4 md:grid-cols-2">
          <Card>
            <CardHeader>
              <Layers className="h-5 w-5 text-primary" />
              <CardTitle>Campanhas</CardTitle>
              <CardDescription>
                Planeje produtos, atribua vendedores e acompanhe margem.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button
                variant="accent"
                nativeButton={false}
                render={<Link href="/cadastros/campanhas" />}
              >
                Abrir
                <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <Users className="h-5 w-5 text-primary" />
              <CardTitle>Vendedores</CardTitle>
              <CardDescription>
                Gerencie a equipe que trabalha nas campanhas e em cada loja.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button
                variant="accent"
                nativeButton={false}
                render={<Link href="/cadastros/vendedores" />}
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
