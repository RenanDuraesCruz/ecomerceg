import {
  daysBetweenKeys,
  endOfLocalDay,
  endOfLocalDayFromKey,
  shiftDaysKey,
  shiftYearsKey,
  startOfLocalDay,
  startOfLocalDayFromKey,
  toDateKey,
} from "@/lib/tz";

export const PERIOD_PRESETS = [
  "yesterday",
  "7d",
  "15d",
  "30d",
  "month-current",
  "month-previous",
  "custom",
] as const;
export type PeriodPreset = (typeof PERIOD_PRESETS)[number];

// Ranges relativos terminam em "ontem" — dados do ML para o dia corrente
// chegam incompletos (orders ainda em pagamento, visits parciais) e geram
// quedas falsas no dashboard.
export const PERIOD_LABELS: Record<PeriodPreset, string> = {
  yesterday: "Ontem",
  "7d": "7 dias",
  "15d": "15 dias",
  "30d": "30 dias",
  "month-current": "Mês atual",
  "month-previous": "Mês anterior",
  custom: "Personalizado",
};

export const COMPARE_OPTIONS = ["none", "previous", "year", "custom"] as const;
export type CompareOption = (typeof COMPARE_OPTIONS)[number];

export const COMPARE_LABELS: Record<CompareOption, string> = {
  none: "Sem comparação",
  previous: "Período anterior",
  year: "Ano anterior",
  custom: "Personalizado",
};

export type DateRange = { from: Date; to: Date };

function rangeFromKeys(fromKey: string, toKey: string): DateRange {
  return {
    from: startOfLocalDayFromKey(fromKey),
    to: endOfLocalDayFromKey(toKey),
  };
}

export function rangeFromPreset(preset: PeriodPreset, custom?: DateRange): DateRange {
  const todayKey = toDateKey(new Date());
  const yesterdayKey = shiftDaysKey(todayKey, -1);
  switch (preset) {
    case "yesterday":
      return rangeFromKeys(yesterdayKey, yesterdayKey);
    case "7d":
      return rangeFromKeys(shiftDaysKey(todayKey, -7), yesterdayKey);
    case "15d":
      return rangeFromKeys(shiftDaysKey(todayKey, -15), yesterdayKey);
    case "30d":
      return rangeFromKeys(shiftDaysKey(todayKey, -30), yesterdayKey);
    case "month-current": {
      // Dia 1 do mês atual → ontem. Edge case: se hoje for dia 1, firstKey
      // ficaria > yesterdayKey (range invertido). Clampa pra yesterdayKey.
      const [y, m] = todayKey.split("-").map(Number);
      const firstKey = `${y}-${String(m).padStart(2, "0")}-01`;
      const fromKey = firstKey <= yesterdayKey ? firstKey : yesterdayKey;
      return rangeFromKeys(fromKey, yesterdayKey);
    }
    case "month-previous": {
      // Dia 1 do mês anterior → último dia do mês anterior.
      const [y, m] = todayKey.split("-").map(Number);
      const prevY = m === 1 ? y - 1 : y;
      const prevM = m === 1 ? 12 : m - 1;
      const firstKey = `${prevY}-${String(prevM).padStart(2, "0")}-01`;
      // Day 0 do mês seguinte = último dia do mês anterior (Date interpreta).
      const lastDay = new Date(Date.UTC(prevY, prevM, 0)).getUTCDate();
      const lastKey = `${prevY}-${String(prevM).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;
      return rangeFromKeys(firstKey, lastKey);
    }
    case "custom":
      if (!custom) return rangeFromKeys(shiftDaysKey(todayKey, -7), yesterdayKey);
      return { from: startOfLocalDay(custom.from), to: endOfLocalDay(custom.to) };
  }
}

export function compareRange(
  range: DateRange,
  option: CompareOption,
  customCompare?: DateRange,
): DateRange | null {
  if (option === "none") return null;
  if (option === "custom") {
    if (!customCompare) return null;
    return {
      from: startOfLocalDay(customCompare.from),
      to: endOfLocalDay(customCompare.to),
    };
  }
  const fromKey = toDateKey(range.from);
  const toKey = toDateKey(range.to);
  const days = daysBetweenKeys(fromKey, toKey) + 1;
  if (option === "previous") {
    return rangeFromKeys(shiftDaysKey(fromKey, -days), shiftDaysKey(toKey, -days));
  }
  // year
  return rangeFromKeys(shiftYearsKey(fromKey, -1), shiftYearsKey(toKey, -1));
}

export function rangeToQuery(range: DateRange): { from: string; to: string } {
  return {
    from: toDateKey(range.from),
    to: toDateKey(range.to),
  };
}
