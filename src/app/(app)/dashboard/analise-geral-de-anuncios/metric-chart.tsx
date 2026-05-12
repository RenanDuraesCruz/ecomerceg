"use client";

import { format, parseISO } from "date-fns";
import { ptBR } from "date-fns/locale";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { formatMetric } from "@/lib/format";
import {
  METRICS,
  pointWithDerived,
  type DailyPoint,
  type MetricKey,
} from "@/lib/metrics";

type DerivedPoint = ReturnType<typeof pointWithDerived>;

export function MetricChart({
  series,
  selected,
}: {
  series: DerivedPoint[];
  selected: MetricKey[];
}) {
  if (selected.length === 0) {
    return (
      <div className="grid h-[320px] place-items-center rounded-md border border-dashed border-border text-sm text-muted-foreground">
        Selecione um card de métrica acima para plotar a linha do tempo.
      </div>
    );
  }

  // Two metrics with very different scales need separate Y axes.
  const left = selected[0];
  const right = selected[1];

  return (
    <div className="h-[320px]">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={series} margin={{ top: 12, right: 24, bottom: 0, left: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
          <XAxis
            dataKey="date"
            tick={{ fontSize: 12 }}
            tickFormatter={(value) =>
              format(parseISO(String(value)), "dd/MM", { locale: ptBR })
            }
          />
          <YAxis
            yAxisId="left"
            tick={{ fontSize: 11 }}
            tickFormatter={(v) => compactNumber(v, METRICS[left].format)}
            stroke={METRICS[left].color}
            width={70}
          />
          {right && (
            <YAxis
              yAxisId="right"
              orientation="right"
              tick={{ fontSize: 11 }}
              tickFormatter={(v) => compactNumber(v, METRICS[right].format)}
              stroke={METRICS[right].color}
              width={70}
            />
          )}
          <Tooltip
            contentStyle={{
              borderRadius: 8,
              border: "1px solid hsl(var(--border))",
              fontSize: 12,
            }}
            labelFormatter={(value) =>
              format(parseISO(String(value)), "dd MMM yyyy", { locale: ptBR })
            }
            formatter={((value: unknown, _name: unknown, item: { dataKey?: string }) => {
              const num = typeof value === "number" ? value : Number(value ?? 0);
              const key = item.dataKey as MetricKey | undefined;
              if (!key) return [String(value ?? "—"), ""];
              return [formatMetric(num, METRICS[key].format), METRICS[key].label];
            }) as never}
          />
          <Line
            yAxisId="left"
            type="monotone"
            dataKey={left}
            stroke={METRICS[left].color}
            strokeWidth={2}
            dot={false}
          />
          {right && (
            <Line
              yAxisId="right"
              type="monotone"
              dataKey={right}
              stroke={METRICS[right].color}
              strokeWidth={2}
              dot={false}
            />
          )}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

function compactNumber(value: number, format: "currency" | "number" | "percent") {
  if (format === "percent") return `${(value * 100).toFixed(1)}%`;
  const abs = Math.abs(value);
  if (abs >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${(value / 1_000).toFixed(1)}k`;
  if (format === "currency") return `R$${value.toFixed(0)}`;
  return value.toString();
}
