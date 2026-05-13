export const METRIC_KEYS = [
  "grossSales",
  "netSales",
  "unitsSold",
  "ordersCount",
  "avgPrice",
  "visits",
  "conversion",
  "cancelledOrdersCount",
  "cancelledSales",
] as const;

export type MetricKey = (typeof METRIC_KEYS)[number];

export type MetricMeta = {
  key: MetricKey;
  label: string;
  shortLabel: string;
  format: "currency" | "number" | "percent";
  hint: string;
  /** Color used in the chart (HSL/CSS variable usable from Tailwind/Recharts). */
  color: string;
  /** Quando true, a direção do delta é invertida na coloração: "up" vira ruim
   *  (vermelho) e "down" vira bom (verde). Usado em métricas onde aumentar é
   *  pior (ex.: cancelamentos). */
  lowerIsBetter?: boolean;
};

export const METRICS: Record<MetricKey, MetricMeta> = {
  grossSales: {
    key: "grossSales",
    label: "Valor de Vendas Brutas",
    shortLabel: "Vendas",
    format: "currency",
    hint: "É o valor gerado por todas as suas vendas no período selecionado, sem descontar cancelamentos ou devoluções.",
    color: "#2563eb",
  },
  netSales: {
    key: "netSales",
    label: "Valor de Vendas Líquidas",
    shortLabel: "Líquidas",
    format: "currency",
    hint: "É o valor das vendas pagas no período, já descontando pedidos cancelados, devolvidos ou parcialmente reembolsados.",
    color: "#059669",
  },
  unitsSold: {
    key: "unitsSold",
    label: "Unidades Vendidas",
    shortLabel: "Unidades",
    format: "number",
    hint: "É a soma de todas as unidades vendidas no período selecionado.",
    color: "#16a34a",
  },
  ordersCount: {
    key: "ordersCount",
    label: "Quantidade de Vendas",
    shortLabel: "Pedidos",
    format: "number",
    hint: "É o número de pedidos no período selecionado.",
    color: "#9333ea",
  },
  avgPrice: {
    key: "avgPrice",
    label: "Preço Médio",
    shortLabel: "Preço médio",
    format: "currency",
    hint: "É o ticket médio — valor de vendas brutas dividido pelas unidades vendidas no período.",
    color: "#f59e0b",
  },
  visits: {
    key: "visits",
    label: "Visitas",
    shortLabel: "Visitas",
    format: "number",
    hint: "É o total de visitas registradas nos seus anúncios no período selecionado.",
    color: "#06b6d4",
  },
  conversion: {
    key: "conversion",
    label: "Conversão",
    shortLabel: "Conversão",
    format: "percent",
    hint: "É a taxa de conversão — pedidos divididos pelas visitas no período.",
    color: "#ef4444",
  },
  cancelledOrdersCount: {
    key: "cancelledOrdersCount",
    label: "Vendas Canceladas ou Devolvidas",
    shortLabel: "Canceladas",
    format: "number",
    hint: "É o número de pedidos cancelados ou devolvidos no período (subconjunto de Vendas Brutas).",
    color: "#dc2626",
    lowerIsBetter: true,
  },
  cancelledSales: {
    key: "cancelledSales",
    label: "Valor de Vendas Canceladas ou Devolvidas",
    shortLabel: "R$ cancelado",
    format: "currency",
    hint: "É o valor total dos pedidos cancelados ou devolvidos no período (subconjunto de Vendas Brutas).",
    color: "#b91c1c",
    lowerIsBetter: true,
  },
};

export type DailyPoint = {
  date: string; // ISO yyyy-MM-dd
  grossSales: number;
  unitsSold: number;
  ordersCount: number;
  visits: number;
  cancelledSales: number;
  cancelledOrdersCount: number;
  partiallyRefundedSales: number;
  partiallyRefundedOrdersCount: number;
};

export type MetricTotals = {
  grossSales: number;
  unitsSold: number;
  ordersCount: number;
  avgPrice: number;
  visits: number;
  conversion: number;
  cancelledSales: number;
  cancelledOrdersCount: number;
  netSales: number;
};

export function totalsFromSeries(series: DailyPoint[]): MetricTotals {
  const grossSales = series.reduce((s, p) => s + p.grossSales, 0);
  const unitsSold = series.reduce((s, p) => s + p.unitsSold, 0);
  const ordersCount = series.reduce((s, p) => s + p.ordersCount, 0);
  const visits = series.reduce((s, p) => s + p.visits, 0);
  const cancelledSales = series.reduce((s, p) => s + p.cancelledSales, 0);
  const cancelledOrdersCount = series.reduce(
    (s, p) => s + p.cancelledOrdersCount,
    0,
  );
  const partiallyRefundedSales = series.reduce(
    (s, p) => s + p.partiallyRefundedSales,
    0,
  );
  return {
    grossSales,
    unitsSold,
    ordersCount,
    visits,
    avgPrice: unitsSold > 0 ? grossSales / unitsSold : 0,
    conversion: visits > 0 ? ordersCount / visits : 0,
    cancelledSales,
    cancelledOrdersCount,
    netSales: grossSales - cancelledSales - partiallyRefundedSales,
  };
}

export function pointWithDerived(point: DailyPoint) {
  return {
    ...point,
    avgPrice: point.unitsSold > 0 ? point.grossSales / point.unitsSold : 0,
    conversion: point.visits > 0 ? point.ordersCount / point.visits : 0,
    netSales:
      point.grossSales - point.cancelledSales - point.partiallyRefundedSales,
  };
}
