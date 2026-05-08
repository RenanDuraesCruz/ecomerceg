import { Suspense } from "react";
import Link from "next/link";
import { LoginForm } from "./login-form";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export default function LoginPage() {
  return (
    <Card className="w-full max-w-md">
      <CardHeader>
        <CardTitle className="text-2xl">Entrar</CardTitle>
        <CardDescription>
          Acesse o EcomerceG+ com seu email e senha.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Suspense>
          <LoginForm />
        </Suspense>
      </CardContent>
      <CardFooter className="text-sm text-muted-foreground">
        Ainda não tem conta?{" "}
        <Link href="/signup" className="ml-1 text-primary underline-offset-4 hover:underline">
          Criar conta
        </Link>
      </CardFooter>
    </Card>
  );
}
