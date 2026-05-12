"use client";

import { ChevronDown } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

export type MultiSelectOption = { id: string; name: string };

export function MultiSelectFilter({
  options,
  selected,
  onChange,
  placeholder = "Todos",
  width = "w-[200px]",
  emptyMessage = "Nenhuma opção",
}: {
  options: MultiSelectOption[];
  selected: Set<string>;
  onChange: (next: Set<string>) => void;
  placeholder?: string;
  width?: string;
  emptyMessage?: string;
}) {
  function toggle(id: string) {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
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
