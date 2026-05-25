"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function AcceptInviteForm({
  token,
  prefilledEmail,
  prefilledName,
}: {
  token: string;
  prefilledEmail: string | null;
  prefilledName: string | null;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);

    const data = new FormData(event.currentTarget);
    const email = String(data.get("email") ?? "").toLowerCase().trim();
    const password = String(data.get("password") ?? "");
    const name = String(data.get("name") ?? "");

    const res = await fetch(`/api/invitations/accept/${token}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password, name: name || undefined }),
    });

    if (!res.ok) {
      setPending(false);
      const body = await res.json().catch(() => ({}));
      toast.error(body?.error ?? "Não foi possível aceitar o convite.");
      return;
    }

    const result = await signIn("credentials", { email, password, redirect: false });
    setPending(false);

    if (result?.error) {
      toast.success("Conta criada! Faça login.");
      router.push("/login");
      return;
    }

    toast.success("Bem-vindo!");
    router.push("/");
    router.refresh();
  }

  const emailLocked = Boolean(prefilledEmail);

  return (
    <form className="space-y-4" onSubmit={onSubmit}>
      <div className="space-y-2">
        <Label htmlFor="name">Seu nome</Label>
        <Input
          id="name"
          name="name"
          autoComplete="name"
          defaultValue={prefilledName ?? ""}
          required
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="email">Email</Label>
        <Input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          required
          defaultValue={prefilledEmail ?? ""}
          readOnly={emailLocked}
          className={emailLocked ? "bg-muted text-muted-foreground" : undefined}
        />
        {emailLocked && (
          <p className="text-xs text-muted-foreground">
            Esse email foi definido pelo responsável e não pode ser alterado.
          </p>
        )}
      </div>
      <div className="space-y-2">
        <Label htmlFor="password">Crie sua senha</Label>
        <Input
          id="password"
          name="password"
          type="password"
          autoComplete="new-password"
          required
          minLength={6}
        />
        <p className="text-xs text-muted-foreground">Mínimo 6 caracteres.</p>
      </div>
      <Button type="submit" className="w-full" disabled={pending}>
        {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
        Aceitar convite e entrar
      </Button>
    </form>
  );
}
