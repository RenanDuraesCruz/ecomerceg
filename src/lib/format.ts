const currencyFmt = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

const numberFmt = new Intl.NumberFormat("pt-BR");

const percentFmt = new Intl.NumberFormat("pt-BR", {
  style: "percent",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatMetric(value: number, format: "currency" | "number" | "percent") {
  if (!Number.isFinite(value)) return "—";
  switch (format) {
    case "currency":
      return currencyFmt.format(value);
    case "number":
      return numberFmt.format(Math.round(value));
    case "percent":
      return percentFmt.format(value);
  }
}

export type DeltaDirection = "up" | "down" | "flat";

export function formatDelta(
  current: number,
  previous: number,
): { label: string; direction: DeltaDirection } {
  if (previous === 0) {
    if (current === 0) return { label: "0%", direction: "flat" };
    return { label: "—", direction: "flat" };
  }
  const ratio = (current - previous) / Math.abs(previous);
  const direction: DeltaDirection = ratio > 0 ? "up" : ratio < 0 ? "down" : "flat";
  const label = `${ratio > 0 ? "+" : ""}${(ratio * 100).toFixed(1)}%`;
  return { label, direction };
}
