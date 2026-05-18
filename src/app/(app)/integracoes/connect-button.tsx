"use client";

import { useState } from "react";
import { Loader2, Plus } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PROVIDER_LABELS, type IntegrationProvider } from "@/lib/integrations";

// Slug usado na URL de cada provider. Mantido aqui pra evitar acoplamento da UI
// com nomes de pasta no app router. Adicionar nova entry quando habilitar SHOPEE.
const PROVIDER_SLUG: Record<IntegrationProvider, string> = {
  MERCADO_LIVRE: "mercadolivre",
  TINY_ERP: "tiny",
  SHOPEE: "shopee",
};

export function ConnectButton({ provider }: { provider: IntegrationProvider }) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);

    const data = new FormData(event.currentTarget);
    const label = String(data.get("label") ?? "").trim();
    if (!label) {
      setPending(false);
      toast.error("Informe um rótulo para a conta.");
      return;
    }

    try {
      const res = await fetch(
        `/api/integrations/${PROVIDER_SLUG[provider]}/connect`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ label }),
        },
      );
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body?.error ?? "Falha ao iniciar conexão.");
      }
      const { authorizeUrl } = (await res.json()) as { authorizeUrl: string };
      window.location.href = authorizeUrl;
    } catch (err) {
      setPending(false);
      toast.error(err instanceof Error ? err.message : "Erro inesperado.");
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button className="w-full" />}>
        <Plus className="mr-2 h-4 w-4" />
        Conectar conta {PROVIDER_LABELS[provider]}
      </DialogTrigger>
      <DialogContent>
        <form onSubmit={onSubmit}>
          <DialogHeader>
            <DialogTitle>Conectar {PROVIDER_LABELS[provider]}</DialogTitle>
            <DialogDescription>
              Dê um nome para identificar esta conta. Você será redirecionado
              para o {PROVIDER_LABELS[provider]} autorizar o acesso.
            </DialogDescription>
          </DialogHeader>
          <div className="my-4 space-y-2">
            <Label htmlFor="label">Rótulo da conta</Label>
            <Input
              id="label"
              name="label"
              placeholder="Ex.: Loja Principal"
              required
              autoFocus
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setOpen(false)} disabled={pending}>
              Cancelar
            </Button>
            <Button type="submit" disabled={pending}>
              {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Continuar para o {PROVIDER_LABELS[provider]}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
