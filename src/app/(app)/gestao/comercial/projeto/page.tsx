import { FolderKanban } from "lucide-react";

import { auth } from "@/auth";
import { AppTopbar } from "@/components/app-topbar";
import { Card, CardContent } from "@/components/ui/card";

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
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-16 text-center">
            <FolderKanban className="h-10 w-10 text-muted-foreground" />
            <div className="text-base font-medium">Em construção</div>
            <p className="max-w-md text-sm text-muted-foreground">
              Esse espaço vai abrigar os projetos comerciais. Vamos definir o
              escopo na próxima conversa.
            </p>
          </CardContent>
        </Card>
      </main>
    </>
  );
}
