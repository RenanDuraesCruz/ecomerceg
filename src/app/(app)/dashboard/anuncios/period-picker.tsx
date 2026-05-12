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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  COMPARE_LABELS,
  COMPARE_OPTIONS,
  PERIOD_LABELS,
  PERIOD_PRESETS,
  type CompareOption,
  type DateRange,
  type PeriodPreset,
} from "@/lib/period";

export type PeriodState = {
  preset: PeriodPreset;
  custom: DateRange;
  compare: CompareOption;
  customCompare: DateRange;
};

function FilterLabel({ children }: { children: React.ReactNode }) {
  return (
    <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
      {children}
    </span>
  );
}

// Popover de date-range com confirmação explícita. Sem o "Aplicar" o calendar
// fecha sozinho assim que o usuário escolhe a 2ª data — fica difícil ajustar.
function DateRangePopover({
  label,
  value,
  onChange,
}: {
  label: string;
  value: DateRange;
  onChange: (range: DateRange) => void;
}) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState<{ from?: Date; to?: Date }>({
    from: value.from,
    to: value.to,
  });

  useEffect(() => {
    if (open) {
      setPending({ from: value.from, to: value.to });
    }
  }, [open, value.from, value.to]);

  const canApply = !!pending.from && !!pending.to;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={<Button variant="outline" className="justify-start font-normal" />}
      >
        <CalendarIcon className="mr-2 h-4 w-4" />
        {format(value.from, "dd/MM/yyyy", { locale: ptBR })}
        {" – "}
        {format(value.to, "dd/MM/yyyy", { locale: ptBR })}
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          mode="range"
          numberOfMonths={1}
          showOutsideDays={false}
          locale={ptBR}
          defaultMonth={pending.from ?? value.from}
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
              onClick={() => {
                setOpen(false);
              }}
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

export function PeriodPicker({
  value,
  onChange,
}: {
  value: PeriodState;
  onChange: (next: PeriodState) => void;
}) {
  return (
    <div className="flex flex-wrap items-end gap-3">
      <div className="flex flex-col gap-1.5">
        <FilterLabel>Período</FilterLabel>
        <Select
          value={value.preset}
          onValueChange={(v) => onChange({ ...value, preset: v as PeriodPreset })}
        >
          <SelectTrigger className="w-[160px]">
            <SelectValue>
              {(v) => PERIOD_LABELS[v as PeriodPreset] ?? "Selecione"}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {PERIOD_PRESETS.map((p) => (
              <SelectItem key={p} value={p}>
                {PERIOD_LABELS[p]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {value.preset === "custom" && (
        <div className="flex flex-col gap-1.5">
          <FilterLabel>Datas</FilterLabel>
          <DateRangePopover
            label="Selecione o período e aplique"
            value={value.custom}
            onChange={(range) => onChange({ ...value, custom: range })}
          />
        </div>
      )}

      <div className="flex flex-col gap-1.5">
        <FilterLabel>Comparar com</FilterLabel>
        <Select
          value={value.compare}
          onValueChange={(v) => onChange({ ...value, compare: v as CompareOption })}
        >
          <SelectTrigger className="w-[200px]">
            <SelectValue>
              {(v) => COMPARE_LABELS[v as CompareOption] ?? "Selecione"}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {COMPARE_OPTIONS.map((opt) => (
              <SelectItem key={opt} value={opt}>
                {COMPARE_LABELS[opt]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {value.compare === "custom" && (
        <div className="flex flex-col gap-1.5">
          <FilterLabel>Datas comparativo</FilterLabel>
          <DateRangePopover
            label="Período para comparar"
            value={value.customCompare}
            onChange={(range) => onChange({ ...value, customCompare: range })}
          />
        </div>
      )}
    </div>
  );
}
