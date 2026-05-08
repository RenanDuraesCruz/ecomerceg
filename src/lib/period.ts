import {
  startOfDay,
  endOfDay,
  subDays,
  subYears,
  differenceInCalendarDays,
  formatISO,
} from "date-fns";

export const PERIOD_PRESETS = ["today", "yesterday", "7d", "15d", "30d", "custom"] as const;
export type PeriodPreset = (typeof PERIOD_PRESETS)[number];

export const PERIOD_LABELS: Record<PeriodPreset, string> = {
  today: "Hoje",
  yesterday: "Ontem",
  "7d": "7 dias",
  "15d": "15 dias",
  "30d": "30 dias",
  custom: "Personalizado",
};

export const COMPARE_OPTIONS = ["none", "previous", "year"] as const;
export type CompareOption = (typeof COMPARE_OPTIONS)[number];

export const COMPARE_LABELS: Record<CompareOption, string> = {
  none: "Sem comparação",
  previous: "Período anterior",
  year: "Ano anterior",
};

export type DateRange = { from: Date; to: Date };

export function rangeFromPreset(preset: PeriodPreset, custom?: DateRange): DateRange {
  const now = new Date();
  switch (preset) {
    case "today":
      return { from: startOfDay(now), to: endOfDay(now) };
    case "yesterday": {
      const y = subDays(now, 1);
      return { from: startOfDay(y), to: endOfDay(y) };
    }
    case "7d":
      return { from: startOfDay(subDays(now, 6)), to: endOfDay(now) };
    case "15d":
      return { from: startOfDay(subDays(now, 14)), to: endOfDay(now) };
    case "30d":
      return { from: startOfDay(subDays(now, 29)), to: endOfDay(now) };
    case "custom":
      if (!custom) return { from: startOfDay(subDays(now, 6)), to: endOfDay(now) };
      return { from: startOfDay(custom.from), to: endOfDay(custom.to) };
  }
}

export function compareRange(range: DateRange, option: CompareOption): DateRange | null {
  if (option === "none") return null;
  const days = differenceInCalendarDays(range.to, range.from) + 1;
  if (option === "previous") {
    return {
      from: startOfDay(subDays(range.from, days)),
      to: endOfDay(subDays(range.to, days)),
    };
  }
  // year
  return {
    from: startOfDay(subYears(range.from, 1)),
    to: endOfDay(subYears(range.to, 1)),
  };
}

export function rangeToQuery(range: DateRange): { from: string; to: string } {
  return {
    from: formatISO(range.from, { representation: "date" }),
    to: formatISO(range.to, { representation: "date" }),
  };
}
