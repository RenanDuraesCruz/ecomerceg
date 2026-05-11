import {
  endOfLocalDayFromKey,
  shiftDaysKey,
  startOfLocalDayFromKey,
  toDateKey,
} from "@/lib/tz";

// Janela rolling de 4 meses: mês corrente + 3 meses anteriores completos.
// Outcome desejado: 24/abr deve sempre bater com painel ML mesmo que tenhamos
// >1000 vendas nesse intervalo (window splitting cobre o cap), e janeiro fica
// fora quando virar maio.
export function defaultBackfillRange(now: Date): { from: Date; to: Date } {
  const todayKey = toDateKey(now);
  const [yearStr, monthStr] = todayKey.split("-");
  const year = Number(yearStr);
  const month = Number(monthStr);

  // Mês corrente é `month`. Queremos início do mês 3 atrás: (month - 3).
  // JS Date normaliza valores fora de 1..12 — Date.UTC(2026, -2, 1) = Out/2025.
  const from = new Date(Date.UTC(year, month - 1 - 3, 1, 0, 0, 0, 0));
  const fromKey = `${from.getUTCFullYear()}-${String(from.getUTCMonth() + 1).padStart(2, "0")}-01`;

  const toKey = shiftDaysKey(todayKey, -1);

  return {
    from: startOfLocalDayFromKey(fromKey),
    to: endOfLocalDayFromKey(toKey),
  };
}
