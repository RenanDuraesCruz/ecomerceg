"use client";

import { DateRangePopover } from "@/components/date-range-popover";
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
            {COMPARE_OPTIONS.filter((opt) => opt !== "year").map((opt) => (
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
            value={value.customCompare}
            onChange={(range) => onChange({ ...value, customCompare: range })}
          />
        </div>
      )}
    </div>
  );
}
