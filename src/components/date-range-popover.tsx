"use client";

import { useEffect, useState } from "react";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { CalendarIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import type { DateRange } from "@/lib/period";

// Popover de date-range com confirmação explícita. Sem o "Aplicar" o calendar
// fecha sozinho assim que o usuário escolhe a 2ª data — fica difícil ajustar.
// Reusado em todos os pickers de período do app (filtros do dashboard, form
// de campanha).
export function DateRangePopover({
  value,
  onChange,
  placeholder = "Selecione um período",
  triggerClassName,
}: {
  value: DateRange | null;
  onChange: (range: DateRange) => void;
  placeholder?: string;
  triggerClassName?: string;
}) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState<{ from?: Date; to?: Date }>({
    from: value?.from,
    to: value?.to,
  });

  useEffect(() => {
    if (open) {
      setPending({ from: value?.from, to: value?.to });
    }
  }, [open, value?.from, value?.to]);

  const canApply = !!pending.from && !!pending.to;
  const display =
    value?.from && value.to
      ? `${format(value.from, "dd/MM/yyyy", { locale: ptBR })} – ${format(value.to, "dd/MM/yyyy", { locale: ptBR })}`
      : placeholder;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            variant="outline"
            className={`justify-start font-normal ${triggerClassName ?? ""}`}
          />
        }
      >
        <CalendarIcon className="mr-2 h-4 w-4" />
        {display}
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          mode="range"
          numberOfMonths={1}
          showOutsideDays={false}
          locale={ptBR}
          defaultMonth={pending.from ?? value?.from ?? new Date()}
          selected={{ from: pending.from, to: pending.to }}
          onSelect={(range) => {
            setPending({ from: range?.from, to: range?.to });
          }}
        />
        <div className="flex items-center justify-between gap-2 border-t border-border p-3">
          <Button
            variant="ghost"
            size="sm"
            disabled={!pending.from && !pending.to}
            onClick={() => setPending({ from: undefined, to: undefined })}
          >
            Limpar
          </Button>
          <div className="flex gap-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setOpen(false)}
            >
              Cancelar
            </Button>
            <Button
              size="sm"
              disabled={!canApply}
              onClick={() => {
                if (pending.from && pending.to) {
                  onChange({ from: pending.from, to: pending.to });
                  setOpen(false);
                }
              }}
            >
              Aplicar
            </Button>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
