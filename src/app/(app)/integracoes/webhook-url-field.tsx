"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Copy, RefreshCw, Webhook } from "lucide-react";

import { Button } from "@/components/ui/button";

function formatRelative(date: Date): string {
  const diffMs = Date.now() - date.getTime();
  const sec = Math.floor(diffMs / 1000);
  if (sec < 60) return `${sec}s atrás`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min} min atrás`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h}h atrás`;
  const d = Math.floor(h / 24);
  return `${d}d atrás`;
}

// Mostra a URL do webhook pra o user copiar e registrar no painel do Tiny.
// O token é o segredo que autentica os eventos — sem ele, /webhook rejeita.
export function WebhookUrlField({
  token,
  lastAt,
  lastEvent,
  count,
}: {
  token: string;
  lastAt: Date | null;
  lastEvent: string | null;
  count: number;
}) {
  const router = useRouter();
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
      <div className="flex items-center gap-2 pt-1 text-[11px]">
        {lastAt ? (
          <span className="inline-flex items-center gap-1.5 rounded border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 text-emerald-900 dark:text-emerald-200">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
            {count} evento{count === 1 ? "" : "s"} · último {formatRelative(lastAt)}
            {lastEvent ? ` (${lastEvent})` : ""}
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 rounded border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-amber-900 dark:text-amber-200">
            <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
            Aguardando primeiro evento
          </span>
        )}
        <Button
          size="sm"
          variant="ghost"
          onClick={() => router.refresh()}
          className="h-6 px-2 text-[10px]"
          aria-label="Recarregar status"
          title="Recarregar"
        >
          <RefreshCw className="h-3 w-3" />
        </Button>
      </div>
    </div>
  );
}
