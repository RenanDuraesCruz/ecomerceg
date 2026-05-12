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

// Popover de data única com confirmação explícita (Aplicar/Cancelar/Limpar).
// Mesmo estilo do DateRangePopover — Calendar 1 mês, sem dias de outros
// meses, locale pt-BR.
export function SingleDatePopover({
  value,
  onChange,
  placeholder = "Selecione uma data",
  clearable = false,
  triggerClassName,
}: {
  value: Date | null;
  onChange: (date: Date | null) => void;
  placeholder?: string;
  clearable?: boolean;
  triggerClassName?: string;
}) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState<Date | undefined>(value ?? undefined);

  useEffect(() => {
    if (open) setPending(value ?? undefined);
  }, [open, value]);

  const display = value
    ? format(value, "dd/MM/yyyy", { locale: ptBR })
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
          mode="single"
          numberOfMonths={1}
          showOutsideDays={false}
          locale={ptBR}
          defaultMonth={pending ?? value ?? new Date()}
          selected={pending}
          onSelect={(d) => setPending(d)}
        />
        <div className="flex items-center justify-between gap-2 border-t border-border p-3">
          {clearable ? (
            <Button
              variant="ghost"
              size="sm"
              disabled={!pending}
              onClick={() => setPending(undefined)}
            >
              Limpar
            </Button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <Button
              size="sm"
              disabled={!clearable && !pending}
              onClick={() => {
                onChange(pending ?? null);
                setOpen(false);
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
