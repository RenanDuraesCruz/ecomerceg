import Link from "next/link";
import { ArrowRight, Briefcase } from "lucide-react";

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

export default async function GestaoPage() {
  const session = await auth();
  const user = session!.user;

  return (
    <>
      <AppTopbar title="Gestão" user={{ name: user.name, email: user.email }} />
      <main className="flex-1 space-y-6 p-6">
        <div className="grid gap-4 md:grid-cols-2">
          <Card>
            <CardHeader>
              <Briefcase className="h-5 w-5 text-primary" />
              <CardTitle>Comercial</CardTitle>
              <CardDescription>
                Campanhas, vendedores e tudo que envolve o time comercial.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button
                variant="accent"
                nativeButton={false}
                render={<Link href="/gestao/comercial" />}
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
