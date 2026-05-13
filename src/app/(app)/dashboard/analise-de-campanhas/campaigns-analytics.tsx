"use client";

import { useEffect, useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip as RTooltip,
  XAxis,
  YAxis,
} from "recharts";

import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { DateRangePopover } from "@/components/date-range-popover";
import { MultiSelectFilter } from "@/components/multi-select-filter";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  CAMPAIGN_STATUSES,
  CAMPAIGN_STATUS_BADGE,
  CAMPAIGN_STATUS_LABELS,
  type CampaignStatus,
} from "@/lib/campaigns";
import { formatMetric } from "@/lib/format";
import {
  PERIOD_LABELS,
  PERIOD_PRESETS,
  rangeFromPreset,
  rangeToQuery,
  type DateRange,
  type PeriodPreset,
} from "@/lib/period";
import { cn } from "@/lib/utils";

type Kpis = {
  revenue: number;
  units: number;
  ordersCount: number;
  visits: number;
  conversion: number | null;
  realizedMargin: number | null;
  plannedMargin: number | null;
  topSku: { sku: string; title: string; revenue: number } | null;
};

type CampaignRow = {
  id: string;
  name: string;
  productFamily: string | null;
  status: string;
  startDate: string;
  endDate: string | null;
  statusChangedAt: string;
  itemsCount: number;
  sellers: { id: string; name: string; active: boolean }[];
};

type SellerOption = { id: string; name: string };

type RankMetric = "revenue" | "ordersCount" | "units";

const RANK_LABELS: Record<RankMetric, string> = {
  revenue: "Faturamento",
  ordersCount: "Qtd. Vendas",
  units: "Unidades Vendidas",
};

const RANK_FORMAT: Record<RankMetric, "currency" | "number"> = {
  revenue: "currency",
  ordersCount: "number",
  units: "number",
};

type DashboardView = "top-campaigns";

const VIEW_LABELS: Record<DashboardView, string> = {
  "top-campaigns": "Top campanhas",
};

const initialCustom: DateRange = (() => {
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  return { from: yesterday, to: yesterday };
})();

function FilterLabel({ children }: { children: React.ReactNode }) {
  return (
    <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
      {children}
    </span>
  );
}

// ────────────────────────────── Top campanhas ──────────────────────────────

function TopCampaignsChart({
  campaigns,
  kpisMap,
}: {
  campaigns: CampaignRow[];
  kpisMap: Record<string, Kpis>;
}) {
  const [metric, setMetric] = useState<RankMetric>("revenue");

  const data = useMemo(() => {
    return campaigns
      .map((c) => {
        const k = kpisMap[c.id];
        return {
          id: c.id,
          name: c.name,
          revenue: k?.revenue ?? 0,
          ordersCount: k?.ordersCount ?? 0,
          units: k?.units ?? 0,
        };
      })
      .filter((r) => r[metric] > 0)
      .sort((a, b) => b[metric] - a[metric])
      .slice(0, 10);
  }, [campaigns, kpisMap, metric]);

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between gap-3">
          <CardTitle className="text-base">Top campanhas</CardTitle>
          <Select value={metric} onValueChange={(v) => setMetric(v as RankMetric)}>
            <SelectTrigger size="sm" className="w-[180px]">
              <SelectValue>{(v) => RANK_LABELS[v as RankMetric] ?? ""}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {(Object.keys(RANK_LABELS) as RankMetric[]).map((m) => (
                <SelectItem key={m} value={m}>
                  {RANK_LABELS[m]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </CardHeader>
      <CardContent>
        {data.length === 0 ? (
          <div className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">
            Sem dados pra ranquear no período.
          </div>
        ) : (
          <div style={{ height: Math.max(220, data.length * 40 + 60) }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={data}
                layout="vertical"
                margin={{ top: 4, right: 24, bottom: 4, left: 8 }}
              >
                <CartesianGrid horizontal={false} stroke="var(--border)" />
                <XAxis
                  type="number"
                  tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                  tickFormatter={(v) => formatMetric(v, RANK_FORMAT[metric])}
                />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={160}
                  tick={{ fontSize: 12, fill: "var(--foreground)" }}
                />
                <RTooltip
                  formatter={(value) => {
                    const v = typeof value === "number" ? value : 0;
                    return [formatMetric(v, RANK_FORMAT[metric]), RANK_LABELS[metric]];
                  }}
                  cursor={{ fill: "var(--muted)" }}
                />
                <Bar dataKey={metric} fill="var(--accent)" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// ───────────────────────────── Page (top-level) ─────────────────────────────

export function CampaignsAnalytics({
  initial,
  sellers,
}: {
  initial: CampaignRow[];
  sellers: SellerOption[];
}) {
  const [period, setPeriod] = useState<{
    preset: PeriodPreset;
    custom: DateRange;
  }>({ preset: "30d", custom: initialCustom });
  const [statusFilter, setStatusFilter] = useState<Set<CampaignStatus>>(new Set());
  const [sellerFilter, setSellerFilter] = useState<Set<string>>(new Set());
  const [kpisMap, setKpisMap] = useState<Record<string, Kpis>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<DashboardView>("top-campaigns");

  const range = useMemo(
    () => rangeFromPreset(period.preset, period.custom),
    [period],
  );

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    const params = new URLSearchParams(rangeToQuery(range));
    fetch(`/api/campaigns/analytics?${params.toString()}`)
      .then(async (res) => {
        if (!res.ok) throw new Error("Erro ao carregar análise");
        return (await res.json()) as { kpis: Record<string, Kpis> };
      })
      .then((json) => {
        if (cancelled) return;
        setKpisMap(json.kpis);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : "Erro inesperado");
      })
      .finally(() => {
        if (cancelled) return;
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [range]);

  const filteredCampaigns = useMemo(() => {
    return initial.filter((c) => {
      if (statusFilter.size > 0 && !statusFilter.has(c.status as CampaignStatus))
        return false;
      if (sellerFilter.size > 0) {
        const hit = c.sellers.some((s) => sellerFilter.has(s.id));
        if (!hit) return false;
      }
      return true;
    });
  }, [initial, statusFilter, sellerFilter]);

  function toggleStatus(s: CampaignStatus) {
    setStatusFilter((prev) => {
      const next = new Set(prev);
      if (next.has(s)) next.delete(s);
      else next.add(s);
      return next;
    });
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Filtros</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap items-end gap-3">
          <div className="flex flex-col gap-1.5">
            <FilterLabel>Período</FilterLabel>
            <Select
              value={period.preset}
              onValueChange={(v) =>
                setPeriod({ ...period, preset: v as PeriodPreset })
              }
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

          {period.preset === "custom" && (
            <div className="flex flex-col gap-1.5">
              <FilterLabel>Datas</FilterLabel>
              <DateRangePopover
                value={period.custom}
                onChange={(custom) => setPeriod({ ...period, custom })}
              />
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <FilterLabel>Status</FilterLabel>
            <div className="flex flex-wrap gap-2">
              {CAMPAIGN_STATUSES.map((s) => {
                const active = statusFilter.has(s);
                return (
                  <button
                    key={s}
                    type="button"
                    onClick={() => toggleStatus(s)}
                    className={cn(
                      "inline-flex items-center rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                      active
                        ? CAMPAIGN_STATUS_BADGE[s]
                        : "border-border bg-background text-muted-foreground hover:bg-accent",
                    )}
                  >
                    {CAMPAIGN_STATUS_LABELS[s]}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <FilterLabel>Vendedor</FilterLabel>
            <MultiSelectFilter
              options={sellers}
              selected={sellerFilter}
              onChange={setSellerFilter}
              placeholder="Todos os vendedores"
              width="w-[200px]"
              emptyMessage="Nenhum vendedor cadastrado"
            />
          </div>

          <div className="ml-auto flex items-center gap-3 text-xs text-muted-foreground">
            {loading && (
              <span className="flex items-center gap-1.5">
                <Loader2 className="h-3 w-3 animate-spin" />
                atualizando…
              </span>
            )}
            <span>
              {filteredCampaigns.length} de {initial.length}{" "}
              {initial.length === 1 ? "campanha" : "campanhas"}
            </span>
          </div>
        </CardContent>
      </Card>

      {error && (
        <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
          {error}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {(Object.keys(VIEW_LABELS) as DashboardView[]).map((v) => {
          const active = view === v;
          return (
            <button
              key={v}
              type="button"
              onClick={() => setView(v)}
              className={cn(
                "inline-flex items-center rounded-md border px-4 py-2 text-sm font-medium transition-colors",
                active
                  ? "border-accent bg-accent text-accent-foreground shadow-sm"
                  : "border-border bg-background text-foreground hover:bg-muted",
              )}
            >
              {VIEW_LABELS[v]}
            </button>
          );
        })}
      </div>

      {view === "top-campaigns" && (
        <TopCampaignsChart campaigns={filteredCampaigns} kpisMap={kpisMap} />
      )}
    </div>
  );
}
