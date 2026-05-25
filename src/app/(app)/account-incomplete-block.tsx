import { Lock } from "lucide-react";

import { SignOutButton } from "@/components/sign-out-button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

// Mostrado quando um MEMBER tenta entrar mas a Account ainda não completou o
// onboarding (cliente OWNER não preencheu CNPJ/endereço/etc). MEMBER não pode
// preencher esses dados — só logout e esperar o OWNER liberar.
export function AccountIncompleteBlock({
  accountName,
}: {
  accountName: string;
}) {
  return (
    <div className="grid min-h-screen place-items-center bg-muted/30 p-4">
      <Card className="w-full max-w-md">
        <CardHeader>
          <Lock className="h-6 w-6 text-muted-foreground" />
          <CardTitle className="text-primary">Acesso bloqueado</CardTitle>
          <CardDescription>
            A conta <strong>{accountName}</strong> ainda não está liberada.
            O responsável pela conta precisa terminar de preencher os dados
            empresariais. Quando isso acontecer, você poderá entrar normalmente.
          </CardDescription>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">
          Avise o responsável que existem campos pendentes em Configurações → Conta.
        </CardContent>
        <CardFooter>
          <SignOutButton />
        </CardFooter>
      </Card>
    </div>
  );
}
