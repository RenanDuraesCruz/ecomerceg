"use client";

import { useState } from "react";
import { Check, Copy, Webhook } from "lucide-react";

import { Button } from "@/components/ui/button";

// Mostra a URL do webhook pra o user copiar e registrar no painel do Tiny.
// O token é o segredo que autentica os eventos — sem ele, /webhook rejeita.
export function WebhookUrlField({ token }: { token: string }) {
  const [copied, setCopied] = useState(false);

  // NEXT_PUBLIC_APP_URL é setado no .env (deve ser o domínio público do ngrok).
  // Fallback: window.location.origin (cliente sempre tem isso disponível).
  const base =
    process.env.NEXT_PUBLIC_APP_URL ??
    (typeof window !== "undefined" ? window.location.origin : "");
  const url = `${base}/api/integrations/tiny/webhook?token=${token}`;

  async function copy() {
    await navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="space-y-1">
      <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
        <Webhook className="h-3 w-3" />
        URL do webhook (eventos de estoque)
      </div>
      <div className="flex items-center gap-1">
        <code className="flex-1 truncate rounded border border-border bg-muted px-2 py-1.5 text-[11px]">
          {url}
        </code>
        <Button
          size="sm"
          variant="ghost"
          onClick={copy}
          className="h-7 px-2"
          aria-label="Copiar URL do webhook"
        >
          {copied ? (
            <Check className="h-3.5 w-3.5 text-emerald-500" />
          ) : (
            <Copy className="h-3.5 w-3.5" />
          )}
        </Button>
      </div>
      <p className="text-[10px] leading-relaxed text-muted-foreground">
        Cole essa URL no painel do Tiny em <em>Configurações &gt; Webhooks</em>{" "}
        e ative o evento de <strong>lançamento de estoque</strong> — quando
        chega notificação, atualizamos o saldo do produto no nosso espelho
        local em tempo real (sem precisar do botão &quot;Sincronizar
        estoque&quot;).
      </p>
    </div>
  );
}
