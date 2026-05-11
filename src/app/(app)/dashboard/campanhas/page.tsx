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

export default async function CampanhasPage() {
  const session = await auth();
  const user = session!.user;

  return (
    <>
      <AppTopbar
        title="Campanhas"
        subtitle="Em breve"
        user={{ name: user.name, email: user.email }}
      />
      <main className="flex-1 space-y-6 p-6">
        <Card>
          <CardHeader>
            <Layers className="h-5 w-5 text-primary" />
            <CardTitle className="mt-2 text-lg">Em breve</CardTitle>
            <CardDescription>
              Esta área vai permitir agrupar anúncios por SKU em campanhas pra
              filtrar várias vendas de uma vez na Análise de Anúncios.
            </CardDescription>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            Por enquanto sem ações disponíveis.
          </CardContent>
        </Card>
      </main>
    </>
  );
}
