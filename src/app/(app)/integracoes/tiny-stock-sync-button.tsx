"use client";

import { useState } from "react";
import { Loader2, Package } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";

// Backfill manual do estoque do Tiny: itera todos TinyProducts ativos e busca
// /estoque/{id} pra cada um. Custo: ~35 min pra 4k produtos. Após o primeiro
// backfill, o webhook do Tiny mantém o estoque atualizado em tempo real.
export function TinyStockSyncButton() {
  const [pending, setPending] = useState(false);

  async function onClick() {
    if (pending) return;
    const confirmed = window.confirm(
      "Backfill de estoque pode demorar até ~35 min pra ~4k produtos. Rodar agora?",
    );
    if (!confirmed) return;
    setPending(true);
    try {
      const res = await fetch("/api/integrations/tiny/stock/sync", {
        method: "POST",
      });
      const json = (await res.json()) as {
        updated?: number;
        failed?: number;
        total?: number;
        skipped?: number;
        error?: string;
      };
      if (!res.ok) throw new Error(json.error ?? `Falha (${res.status})`);
      toast.success("Backfill de estoque concluído", {
        description: `${json.updated ?? 0} atualizados · ${json.failed ?? 0} falhas · ${json.skipped ?? 0} já estavam em dia`,
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao sincronizar estoque");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col gap-1">
      <Button size="sm" variant="outline" onClick={onClick} disabled={pending}>
        {pending ? (
          <Loader2 className="mr-2 h-3 w-3 animate-spin" />
        ) : (
          <Package className="mr-2 h-3 w-3" />
        )}
        Sincronizar estoque
      </Button>
      <p className="text-[10px] leading-relaxed text-muted-foreground">
        Carga inicial — rode uma vez. Com o webhook abaixo configurado, o
        estoque atualiza sozinho a cada lançamento no Tiny e esse botão não
        é mais necessário.
      </p>
    </div>
  );
}
