"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type Initial = {
  name: string;
  email: string;
  createdAt: string;
};

export function ProfileForm({ initial }: { initial: Initial }) {
  const router = useRouter();
  const { update } = useSession();

  const [name, setName] = useState(initial.name);
  const [email, setEmail] = useState(initial.email);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [pending, setPending] = useState(false);

  const emailChanged = email.trim().toLowerCase() !== initial.email.toLowerCase();
  const wantsPasswordChange = newPassword.length > 0;
  const requiresCurrentPassword = emailChanged || wantsPasswordChange;

  async function onSubmit() {
    if (wantsPasswordChange && newPassword.length < 6) {
      toast.error("Senha nova precisa ter ao menos 6 caracteres.");
      return;
    }
    if (wantsPasswordChange && newPassword !== confirmPassword) {
      toast.error("Senhas novas não batem.");
      return;
    }
    if (requiresCurrentPassword && !currentPassword) {
      toast.error("Informe a senha atual.");
      return;
    }

    const body: Record<string, string> = {};
    const trimmedName = name.trim();
    if (trimmedName !== (initial.name ?? "")) body.name = trimmedName;
    if (emailChanged) body.email = email.trim();
    if (wantsPasswordChange) body.newPassword = newPassword;
    if (requiresCurrentPassword) body.currentPassword = currentPassword;

    if (Object.keys(body).length === 0) {
      toast.info("Nada pra atualizar.");
      return;
    }

    setPending(true);
    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = (await res.json()) as {
        error?: string;
        user?: { name: string | null; email: string };
      };
      if (!res.ok) throw new Error(json.error ?? "Falha ao atualizar perfil.");
      toast.success("Perfil atualizado");
      // Sincroniza session JWT com novos dados — UI atualiza sem reload.
      await update({
        user: { name: json.user?.name ?? null, email: json.user?.email },
      });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro inesperado");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Dados da conta</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="profile-name">Nome</Label>
              <Input
                id="profile-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Como você quer ser chamado"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="profile-email">Email</Label>
              <Input
                id="profile-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
              {emailChanged && (
                <p className="text-xs text-muted-foreground">
                  Mudar email exige a senha atual.
                </p>
              )}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Senha</CardTitle>
            <CardDescription className="text-xs">
              Preencha só se quiser trocar. Mínimo de 6 caracteres.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="profile-new-password">Nova senha</Label>
              <Input
                id="profile-new-password"
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                autoComplete="new-password"
                placeholder="••••••"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="profile-confirm-password">
                Confirmar nova senha
              </Label>
              <Input
                id="profile-confirm-password"
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                autoComplete="new-password"
                placeholder="••••••"
                disabled={!wantsPasswordChange}
              />
            </div>
          </CardContent>
        </Card>

        {requiresCurrentPassword && (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Confirmação</CardTitle>
              <CardDescription className="text-xs">
                Mudanças sensíveis exigem sua senha atual.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="space-y-2">
                <Label htmlFor="profile-current-password">Senha atual</Label>
                <Input
                  id="profile-current-password"
                  type="password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  autoComplete="current-password"
                  placeholder="••••••"
                />
              </div>
            </CardContent>
          </Card>
        )}

        <div className="flex justify-end">
          <Button onClick={onSubmit} disabled={pending}>
            Salvar alterações
          </Button>
        </div>
      </div>

      <Card className="h-fit">
        <CardHeader>
          <CardTitle className="text-base">Resumo</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          <div>
            <div className="text-[11px] uppercase tracking-wide text-muted-foreground">
              Conta criada em
            </div>
            <div>
              {new Date(initial.createdAt).toLocaleDateString("pt-BR", {
                day: "2-digit",
                month: "2-digit",
                year: "numeric",
              })}
            </div>
          </div>
          <div>
            <div className="text-[11px] uppercase tracking-wide text-muted-foreground">
              Email atual
            </div>
            <div className="break-all">{initial.email}</div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
