import { Layers } from "lucide-react";

import { auth } from "@/auth";
import { AppTopbar } from "@/components/app-topbar";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export default async function AnaliseDeCampanhasPage() {
  const session = await auth();
  const user = session!.user;

  return (
    <>
      <AppTopbar
        title="Análise de Campanhas"
        user={{ name: user.name, email: user.email }}
        backHref="/dashboard"
        parents={[{ label: "Dashboard", href: "/dashboard" }]}
      />
      <main className="flex-1 space-y-6 p-6">
        <Card>
          <CardHeader>
            <Layers className="h-5 w-5 text-primary" />
            <CardTitle>Em breve</CardTitle>
            <CardDescription>
              Relatório dedicado das suas campanhas. Vai mostrar, por campanha:
              vendas realizadas (R$ + unidades), margem real vs planejada,
              conversão e o SKU top performer.
            </CardDescription>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            Aguardando ajustes no cadastro de Campanhas pra liberar o relatório.
          </CardContent>
        </Card>
      </main>
    </>
  );
}
