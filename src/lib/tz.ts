// Single source of truth para conversões data ↔ string nesse app.
//
// Toda a UI e os dados do ML são pensados em America/Sao_Paulo. Antes desse
// módulo, a base usava `formatISO(d, { representation: "date" })` (TZ local
// do server) misturado com `new Date("YYYY-MM-DD")` (UTC midnight) — em
// servers fora de BRT isso girava o "dia" de cada DailyMetric e o filtro
// "Hoje" mostrava o dia anterior.

const APP_TZ = "America/Sao_Paulo";
const DAY_MS = 24 * 60 * 60 * 1000;

const dateKeyFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: APP_TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const partsFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: APP_TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

/** "YYYY-MM-DD" do instante interpretado em APP_TZ. */
export function toDateKey(d: Date): string {
  return dateKeyFormatter.format(d);
}

/** Offset (ms) entre UTC e APP_TZ no instante. Negativo no Brasil (UTC-3). */
function tzOffsetMs(at: Date): number {
  const parts = partsFormatter.formatToParts(at);
  let y = 0, m = 0, d = 0, hh = 0, mm = 0, ss = 0;
  for (const p of parts) {
    switch (p.type) {
      case "year": y = +p.value; break;
      case "month": m = +p.value; break;
      case "day": d = +p.value; break;
      case "hour": hh = +p.value === 24 ? 0 : +p.value; break;
      case "minute": mm = +p.value; break;
      case "second": ss = +p.value; break;
    }
  }
  return Date.UTC(y, m - 1, d, hh, mm, ss) - at.getTime();
}

/** Instante UTC para 00:00:00 do dia em APP_TZ. */
export function startOfLocalDayFromKey(key: string): Date {
  const [y, m, d] = key.split("-").map(Number);
  const naiveUtc = Date.UTC(y, m - 1, d, 0, 0, 0, 0);
  // Calcula o offset no próprio instante candidato (Brasil hoje sem DST,
  // mas o cálculo é robusto se voltarem a adotar).
  const probe = new Date(naiveUtc);
  return new Date(naiveUtc - tzOffsetMs(probe));
}

/** Último ms do dia em APP_TZ (start + 24h - 1ms). */
export function endOfLocalDayFromKey(key: string): Date {
  const start = startOfLocalDayFromKey(key);
  return new Date(start.getTime() + DAY_MS - 1);
}

export function startOfLocalDay(d: Date): Date {
  return startOfLocalDayFromKey(toDateKey(d));
}

export function endOfLocalDay(d: Date): Date {
  return endOfLocalDayFromKey(toDateKey(d));
}

/** Soma N dias na key (tolera N negativo). Retorna nova key. */
export function shiftDaysKey(key: string, days: number): string {
  const start = startOfLocalDayFromKey(key);
  return toDateKey(new Date(start.getTime() + days * DAY_MS));
}

/** Lista keys "YYYY-MM-DD" de from até to (inclusive), tudo em APP_TZ. */
export function eachDayKeyInRange(from: Date, to: Date): string[] {
  const fromKey = toDateKey(from);
  const toKey = toDateKey(to);
  const out: string[] = [];
  let cursor = fromKey;
  // Loop por keys evita deriva de 24h × DST.
  while (cursor <= toKey) {
    out.push(cursor);
    cursor = shiftDaysKey(cursor, 1);
  }
  return out;
}

/** Diferença em dias inteiros entre duas keys (toKey - fromKey). */
export function daysBetweenKeys(fromKey: string, toKey: string): number {
  const a = startOfLocalDayFromKey(fromKey).getTime();
  const b = startOfLocalDayFromKey(toKey).getTime();
  return Math.round((b - a) / DAY_MS);
}

/** Sub N anos da key, com clamp do dia ao último dia do mês resultante. */
export function shiftYearsKey(key: string, years: number): string {
  const [y, m, d] = key.split("-").map(Number);
  const newY = y + years;
  // Date.UTC com day=0 retorna o último dia do mês anterior — usa pra clampar.
  const lastDayOfMonth = new Date(Date.UTC(newY, m, 0)).getUTCDate();
  const clampedD = Math.min(d, lastDayOfMonth);
  return `${newY}-${String(m).padStart(2, "0")}-${String(clampedD).padStart(2, "0")}`;
}
