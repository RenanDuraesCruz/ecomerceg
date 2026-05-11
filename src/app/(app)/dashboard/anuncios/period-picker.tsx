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

export function PeriodPicker({
  value,
  onChange,
}: {
  value: PeriodState;
  onChange: (next: PeriodState) => void;
}) {
  const [open, setOpen] = useState(false);

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Select
        value={value.preset}
        onValueChange={(v) => onChange({ ...value, preset: v as PeriodPreset })}
      >
        <SelectTrigger className="w-[160px]">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {PERIOD_PRESETS.map((p) => (
            <SelectItem key={p} value={p}>
              {PERIOD_LABELS[p]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      {value.preset === "custom" && (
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
      )}

      <Select
        value={value.compare}
        onValueChange={(v) => onChange({ ...value, compare: v as CompareOption })}
      >
        <SelectTrigger className="w-[200px]">
          <SelectValue />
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
  );
}
