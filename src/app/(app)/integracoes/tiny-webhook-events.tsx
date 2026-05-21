"use client";

import { useEffect, useState } from "react";
import { ChevronDown, ChevronRight, RefreshCw } from "lucide-react";

import { Button } from "@/components/ui/button";

type Event = {
  id: string;
  receivedAt: string;
  eventType: string;
  sku: string | null;
  productName: string | null;
  saldo: number | null;
  delta: number | null;
};

function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export function TinyWebhookEvents() {
  const [open, setOpen] = useState(false);
  const [events, setEvents] = useState<Event[]>([]);
  const [loading, setLoading] = useState(false);

  async function load() {
    setLoading(true);
    try {
      const res = await fetch("/api/integrations/tiny/webhook/events");
      const json = (await res.json()) as { events?: Event[]; error?: string };
      if (res.ok && json.events) setEvents(json.events);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (open && events.length === 0) load();
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="space-y-1">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-1 text-[11px] font-medium text-muted-foreground hover:text-foreground"
      >
        {open ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
        Ver últimos eventos do webhook
      </button>
      {open && (
        <div className="ml-4 space-y-1">
          <div className="flex items-center justify-between text-[10px] text-muted-foreground">
            <span>Últimos 30 · ordenado mais recente primeiro</span>
            <Button
              size="sm"
              variant="ghost"
              onClick={load}
              disabled={loading}
              className="h-5 px-1.5 text-[10px]"
            >
              <RefreshCw className={`h-2.5 w-2.5 ${loading ? "animate-spin" : ""}`} />
            </Button>
          </div>
          {events.length === 0 ? (
            <p className="text-[11px] italic text-muted-foreground">
              {loading ? "Carregando…" : "Sem eventos ainda."}
            </p>
          ) : (
            <div className="overflow-hidden rounded border border-border">
              <table className="w-full text-[11px]">
                <thead className="bg-muted/40">
                  <tr>
                    <th className="px-2 py-1 text-left font-medium">Hora</th>
                    <th className="px-2 py-1 text-left font-medium">Tipo</th>
                    <th className="px-2 py-1 text-left font-medium">SKU</th>
                    <th className="px-2 py-1 text-left font-medium">Produto</th>
                    <th className="px-2 py-1 text-right font-medium">Saldo</th>
                    <th className="px-2 py-1 text-right font-medium">Δ</th>
                  </tr>
                </thead>
                <tbody>
                  {events.map((e) => (
                    <tr key={e.id} className="border-t border-border/40">
                      <td className="px-2 py-1 font-mono text-muted-foreground">
                        {formatTime(e.receivedAt)}
                      </td>
                      <td className="px-2 py-1">{e.eventType}</td>
                      <td className="px-2 py-1 font-mono">{e.sku ?? "—"}</td>
                      <td className="max-w-[200px] truncate px-2 py-1" title={e.productName ?? ""}>
                        {e.productName ?? "—"}
                      </td>
                      <td className="px-2 py-1 text-right font-mono">{e.saldo ?? "—"}</td>
                      <td
                        className={`px-2 py-1 text-right font-mono ${
                          e.delta != null && e.delta > 0
                            ? "text-emerald-600 dark:text-emerald-400"
                            : e.delta != null && e.delta < 0
                              ? "text-destructive"
                              : "text-muted-foreground"
                        }`}
                      >
                        {e.delta != null ? (e.delta > 0 ? `+${e.delta}` : e.delta) : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
