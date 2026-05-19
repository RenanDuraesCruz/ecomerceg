"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ChevronDown, Loader2, Search } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export type SkuOption = {
  id: string;
  sku: string;
  name: string;
  gtin?: string;
};

type SearchMode = "both" | "sku" | "name";

const MODE_LABEL: Record<SearchMode, string> = {
  both: "Ambos",
  sku: "Apenas SKU",
  name: "Apenas nome",
};

type Props = {
  onSelect: (opt: SkuOption) => void;
  placeholder?: string;
  autoFocus?: boolean;
};

type State =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "results"; items: SkuOption[] }
  | { kind: "empty" }
  | { kind: "disconnected" }
  | { kind: "error"; message: string };

const DEBOUNCE_MS = 300;
const MIN_QUERY_LEN = 2;

// Busca produtos no Tiny ERP via /api/integrations/tiny/products. Componente
// agnóstico do contexto — clica num resultado, chama `onSelect({ id, sku, name })`.
// Se a conta Tiny não está conectada, mostra hint linkando pra /integracoes.
export function SkuSearchInput({ onSelect, placeholder, autoFocus }: Props) {
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState<SearchMode>("both");
  const [state, setState] = useState<State>({ kind: "idle" });
  const [showResults, setShowResults] = useState(false);
  // Token monotônico pra descartar respostas atrasadas (chave de corrida quando
  // o usuário digita rápido — a resposta da query "ab" pode chegar depois de "abc").
  const reqIdRef = useRef(0);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < MIN_QUERY_LEN) {
      setState({ kind: "idle" });
      return;
    }
    const myId = ++reqIdRef.current;
    setState({ kind: "loading" });
    const handle = setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/integrations/tiny/products?q=${encodeURIComponent(trimmed)}&mode=${mode}`,
        );
        const json = (await res.json()) as
          | { items: SkuOption[] }
          | { error: string };
        if (myId !== reqIdRef.current) return;
        if (!res.ok) {
          const message = "error" in json ? json.error : "Falha na busca.";
          if (message.toLowerCase().includes("conecte")) {
            setState({ kind: "disconnected" });
            return;
          }
          setState({ kind: "error", message });
          return;
        }
        const items = "items" in json ? json.items : [];
        setState(items.length > 0 ? { kind: "results", items } : { kind: "empty" });
      } catch (err) {
        if (myId !== reqIdRef.current) return;
        setState({
          kind: "error",
          message: err instanceof Error ? err.message : "Erro de rede",
        });
      }
    }, DEBOUNCE_MS);
    return () => clearTimeout(handle);
  }, [query, mode]);

  function pick(opt: SkuOption) {
    onSelect(opt);
    setQuery("");
    setState({ kind: "idle" });
    setShowResults(false);
  }

  return (
    <div className="relative">
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setShowResults(true);
            }}
            onFocus={() => setShowResults(true)}
            placeholder={placeholder ?? "Digite o SKU ou Nome..."}
            autoFocus={autoFocus}
            className="pl-8"
          />
          {state.kind === "loading" && (
            <Loader2 className="absolute right-2.5 top-2.5 h-4 w-4 animate-spin text-muted-foreground" />
          )}
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                variant="outline"
                size="sm"
                type="button"
                title="Refinar busca"
                className="shrink-0"
              />
            }
          >
            {MODE_LABEL[mode]}
            <ChevronDown className="ml-1 h-3.5 w-3.5" />
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            {(Object.keys(MODE_LABEL) as SearchMode[]).map((m) => (
              <DropdownMenuItem
                key={m}
                onClick={() => setMode(m)}
                disabled={m === mode}
              >
                {MODE_LABEL[m]}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {showResults && query.trim().length >= MIN_QUERY_LEN && (
        <div
          className={cn(
            "absolute z-50 mt-1 w-full overflow-hidden rounded-md border border-border bg-popover text-sm shadow-md",
          )}
        >
          {state.kind === "results" && (
            <ul className="max-h-72 overflow-y-auto">
              {state.items.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => pick(item)}
                    className="flex w-full flex-col items-start gap-0.5 px-3 py-2 text-left hover:bg-muted"
                  >
                    <span className="font-medium">{item.name || item.sku}</span>
                    {item.sku && (
                      <span className="text-xs text-muted-foreground">
                        SKU: {item.sku}
                      </span>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {state.kind === "empty" && (
            <div className="px-3 py-3 text-xs text-muted-foreground">
              Nenhum produto encontrado pra &ldquo;{query.trim()}&rdquo;.
            </div>
          )}
          {state.kind === "loading" && (
            <div className="px-3 py-3 text-xs text-muted-foreground">
              Buscando…
            </div>
          )}
          {state.kind === "disconnected" && (
            <div className="space-y-1 px-3 py-3 text-xs">
              <p className="text-muted-foreground">
                Tiny ERP não conectado.
              </p>
              <Link
                href="/integracoes"
                className="font-medium text-accent underline-offset-2 hover:underline"
              >
                Conectar agora →
              </Link>
            </div>
          )}
          {state.kind === "error" && (
            <div className="px-3 py-3 text-xs text-destructive">
              {state.message}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
