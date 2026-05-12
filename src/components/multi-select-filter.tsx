"use client";

import { Check, ChevronDown } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

export type MultiSelectOption = { id: string; name: string };

export type MultiSelectPreset = { label: string; ids: string[] };

export function MultiSelectFilter({
  options,
  selected,
  onChange,
  placeholder = "Todos",
  width = "w-[200px]",
  emptyMessage = "Nenhuma opção",
  presets,
}: {
  options: MultiSelectOption[];
  selected: Set<string>;
  onChange: (next: Set<string>) => void;
  placeholder?: string;
  width?: string;
  emptyMessage?: string;
  /** Atalhos no topo do dropdown — clicar marca/desmarca todos os ids
   *  do preset de uma vez. */
  presets?: MultiSelectPreset[];
}) {
  function toggle(id: string) {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    onChange(next);
  }

  function togglePreset(ids: string[]) {
    if (ids.length === 0) return;
    const allIncluded = ids.every((id) => selected.has(id));
    const next = new Set(selected);
    if (allIncluded) {
      for (const id of ids) next.delete(id);
    } else {
      for (const id of ids) next.add(id);
    }
    onChange(next);
  }

  let triggerText: string;
  if (selected.size === 0) {
    triggerText = placeholder;
  } else if (selected.size === 1) {
    const id = Array.from(selected)[0];
    triggerText = options.find((o) => o.id === id)?.name ?? "1 selecionado";
  } else {
    triggerText = `${selected.size} selecionados`;
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="outline"
            className={cn(width, "justify-between font-normal")}
          />
        }
      >
        <span
          className={cn(
            "truncate",
            selected.size === 0 && "text-muted-foreground",
          )}
        >
          {triggerText}
        </span>
        <ChevronDown className="ml-2 h-4 w-4 shrink-0 text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className={cn(width, "max-h-72 overflow-y-auto")}>
        {options.length === 0 ? (
          <div className="px-2 py-1.5 text-xs text-muted-foreground">
            {emptyMessage}
          </div>
        ) : (
          <>
            {presets && presets.length > 0 && (
              <div className="mb-1 border-b border-border pb-1">
                <div className="px-2 py-1 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                  Atalhos
                </div>
                {presets.map((p) => {
                  const allIncluded =
                    p.ids.length > 0 && p.ids.every((id) => selected.has(id));
                  return (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => togglePreset(p.ids)}
                      className={cn(
                        "flex w-full items-center justify-between gap-2 rounded-sm px-2 py-1.5 text-sm hover:bg-accent",
                        allIncluded && "text-accent",
                      )}
                    >
                      <span className="truncate">{p.label}</span>
                      {allIncluded && <Check className="h-3.5 w-3.5 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            )}
            {options.map((opt) => (
              <label
                key={opt.id}
                className="flex cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 text-sm hover:bg-accent"
              >
                <Checkbox
                  checked={selected.has(opt.id)}
                  onCheckedChange={() => toggle(opt.id)}
                />
                <span className="truncate">{opt.name}</span>
              </label>
            ))}
            {selected.size > 0 && (
              <button
                type="button"
                onClick={() => onChange(new Set())}
                className="mt-1 w-full border-t border-border px-2 py-1.5 text-left text-xs text-muted-foreground hover:bg-accent"
              >
                Limpar seleção
              </button>
            )}
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
