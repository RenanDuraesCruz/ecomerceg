"use client";

import { useState } from "react";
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
};

function FilterLabel({ children }: { children: React.ReactNode }) {
  return (
    <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
      {children}
    </span>
  );
}

export function PeriodPicker({
  value,
  onChange,
}: {
  value: PeriodState;
  onChange: (next: PeriodState) => void;
}) {
  const [open, setOpen] = useState(false);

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
          <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger
              render={<Button variant="outline" className="justify-start font-normal" />}
            >
              <CalendarIcon className="mr-2 h-4 w-4" />
              {format(value.custom.from, "dd/MM/yyyy", { locale: ptBR })}
              {" – "}
              {format(value.custom.to, "dd/MM/yyyy", { locale: ptBR })}
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0" align="start">
              <Calendar
                mode="range"
                numberOfMonths={2}
                defaultMonth={value.custom.from}
                selected={{ from: value.custom.from, to: value.custom.to }}
                onSelect={(range) => {
                  if (range?.from && range?.to) {
                    onChange({
                      ...value,
                      custom: { from: range.from, to: range.to },
                    });
                    setOpen(false);
                  }
                }}
              />
            </PopoverContent>
          </Popover>
        </div>
      )}

      <div className="flex flex-col gap-1.5">
        <FilterLabel>Comparativo</FilterLabel>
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
    </div>
  );
}
