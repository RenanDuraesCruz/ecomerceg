"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { formatDistanceToNow } from "date-fns";
import { ptBR } from "date-fns/locale";
import { AlertCircle, Loader2, RefreshCw } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";

type SyncResult = {
  upserted: number;
  deleted: number;
  total: number;
};

export function TinySyncButton({
  accountId,
  lastSyncAt,
  lastSyncError,
}: {
  accountId: string;
  lastSyncAt: Date | null;
  lastSyncError: string | null;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [, startTransition] = useTransition();

  // `lastSyncError` é usado pra duas coisas:
  // - Mensagem começando com "Sincronizando" → progresso em andamento (info)
  // - Demais textos → erro real (destrutivo)
  const inProgress = lastSyncError?.startsWith("Sincronizando") ?? false;
  const isError = !!lastSyncError && !inProgress;

  async function onClick() {
    setPending(true);
    try {
      const res = await fetch("/api/integrations/tiny/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accountId }),
      });
      const json = (await res.json()) as Partial<SyncResult> & {
        error?: string;
      };
      if (!res.ok) {
        throw new Error(json.error ?? `Falha (${res.status})`);
      }
      toast.success(
        `Sync produtos Tiny concluída`,
        {
          description: `${json.upserted ?? 0} atualizados · ${json.deleted ?? 0} removidos · ${json.total ?? 0} no total`,
        },
      );
      startTransition(() => router.refresh());
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao sincronizar.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex items-center gap-2">
      <Button size="sm" variant="outline" onClick={onClick} disabled={pending}>
        {pending ? (
          <Loader2 className="mr-2 h-3 w-3 animate-spin" />
        ) : (
          <RefreshCw className="mr-2 h-3 w-3" />
        )}
        Sincronizar produtos
      </Button>
      <div className="flex flex-col text-[11px] leading-tight">
        {lastSyncAt ? (
          <span className="text-muted-foreground">
            há {formatDistanceToNow(lastSyncAt, { locale: ptBR })}
          </span>
        ) : (
          <span className="text-muted-foreground">nunca sincronizado</span>
        )}
        {inProgress && (
          <span className="text-muted-foreground" title={lastSyncError ?? ""}>
            {truncate(lastSyncError ?? "", 40)}
          </span>
        )}
        {isError && (
          <span
            className="flex items-center gap-1 text-destructive"
            title={lastSyncError ?? ""}
          >
            <AlertCircle className="h-3 w-3" />
            {truncate(lastSyncError ?? "", 36)}
          </span>
        )}
      </div>
    </div>
  );
}

function truncate(s: string, n: number) {
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
}
