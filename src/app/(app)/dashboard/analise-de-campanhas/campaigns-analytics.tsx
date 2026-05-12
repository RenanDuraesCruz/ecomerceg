"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Clock, Loader2, TrendingDown, TrendingUp } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  CAMPAIGN_STATUSES,
  CAMPAIGN_STATUS_BADGE,
  CAMPAIGN_STATUS_LABELS,
  type CampaignStatus,
  isCampaignStatus,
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

function daysSince(iso: string): number {
  return Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000));
}

function StatusBadge({ status }: { status: CampaignStatus }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium",
        CAMPAIGN_STATUS_BADGE[status],
      )}
    >
      {CAMPAIGN_STATUS_LABELS[status]}
    </span>
  );
}

// ───────────────────────────── Resumo geral ─────────────────────────────

function SummaryHeader({
  campaigns,
  kpisMap,
}: {
  campaigns: CampaignRow[];
  kpisMap: Record<string, Kpis>;
}) {
  const agg = useMemo(() => {
    let revenue = 0;
    let units = 0;
    let orders = 0;
    let visits = 0;
    // Margem realizada ponderada por receita
    let revenueWithMargin = 0;
    let marginValueSum = 0;
    for (const c of campaigns) {
      const k = kpisMap[c.id];
      if (!k) continue;
      revenue += k.revenue;
      units += k.units;
      orders += k.ordersCount;
      visits += k.visits;
      if (k.realizedMargin != null) {
        revenueWithMargin += k.revenue;
        marginValueSum += k.realizedMargin * k.revenue;
      }
    }
    const realizedMargin = revenueWithMargin > 0 ? marginValueSum / revenueWithMargin : null;
    const conversion = visits > 0 ? orders / visits : null;
    return { revenue, units, orders, visits, realizedMargin, conversion };
  }, [campaigns, kpisMap]);

  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-5">
      <SummaryCard label="Faturamento total" value={formatMetric(agg.revenue, "currency")} />
      <SummaryCard label="Pedidos" value={formatMetric(agg.orders, "number")} />
      <SummaryCard label="Unidades" value={formatMetric(agg.units, "number")} />
      <SummaryCard
        label="Margem realizada"
        value={agg.realizedMargin != null ? formatMetric(agg.realizedMargin, "percent") : "—"}
        hint="ponderada por receita"
      />
      <SummaryCard
        label="Conversão"
        value={agg.conversion != null ? formatMetric(agg.conversion, "percent") : "—"}
        hint={`${formatMetric(agg.visits, "number")} visitas`}
      />
    </div>
  );
}

function SummaryCard({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <Card>
      <CardContent className="space-y-1 py-3">
        <div className="text-xs text-muted-foreground">{label}</div>
        <div className="text-xl font-semibold tabular-nums">{value}</div>
        {hint && <div className="text-[11px] text-muted-foreground">{hint}</div>}
      </CardContent>
    </Card>
  );
}

// ──────────────────── Campanhas mais antigas no status ────────────────────

function StaleCampaigns({ campaigns }: { campaigns: CampaignRow[] }) {
  const ranked = useMemo(
    () =>
      [...campaigns]
        .sort((a, b) => daysSince(b.statusChangedAt) - daysSince(a.statusChangedAt))
        .slice(0, 10),
    [campaigns],
  );
  if (ranked.length === 0) return null;
  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-center gap-2">
          <Clock className="h-4 w-4 text-primary" />
          <CardTitle className="text-base">Mais tempo no status atual</CardTitle>
        </div>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Campanha</TableHead>
              <TableHead className="w-[140px]">Status</TableHead>
              <TableHead className="w-[120px] text-right">Dias no status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {ranked.map((c) => {
              const days = daysSince(c.statusChangedAt);
              const status = isCampaignStatus(c.status) ? c.status : "em_aberto";
              return (
                <TableRow key={c.id}>
                  <TableCell>
                    <Link
                      href={`/cadastros/campanhas/${c.id}`}
                      className="inline-flex items-center gap-1 font-medium hover:underline"
                    >
                      {c.name}
                      <ArrowUpRight className="h-3 w-3 text-muted-foreground" />
                    </Link>
                  </TableCell>
                  <TableCell>
                    <StatusBadge status={status} />
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {days === 0 ? "hoje" : days === 1 ? "1 dia" : `${days} dias`}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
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
    const rows = campaigns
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
    return rows;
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
          <div style={{ height: Math.max(180, data.length * 36 + 40) }}>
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
                  width={140}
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

// ───────────────────── Margem realizada vs planejada ─────────────────────

function MarginTable({
  campaigns,
  kpisMap,
}: {
  campaigns: CampaignRow[];
  kpisMap: Record<string, Kpis>;
}) {
  const rows = useMemo(
    () =>
      campaigns
        .map((c) => {
          const k = kpisMap[c.id];
          return {
            id: c.id,
            name: c.name,
            revenue: k?.revenue ?? 0,
            planned: k?.plannedMargin ?? null,
            realized: k?.realizedMargin ?? null,
          };
        })
        .filter((r) => r.planned != null || r.realized != null)
        .sort((a, b) => b.revenue - a.revenue),
    [campaigns, kpisMap],
  );

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Margem realizada vs planejada</CardTitle>
      </CardHeader>
      <CardContent>
        {rows.length === 0 ? (
          <div className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">
            Cadastre custo nos items das campanhas pra ver a margem.
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Campanha</TableHead>
                <TableHead className="w-[120px] text-right">Planejada</TableHead>
                <TableHead className="w-[120px] text-right">Realizada</TableHead>
                <TableHead className="w-[100px] text-right">Δ</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => {
                const diff =
                  r.planned != null && r.realized != null ? r.realized - r.planned : null;
                let arrow: React.ReactNode = null;
                let cls = "";
                if (diff != null) {
                  if (diff > 0.005) {
                    arrow = <TrendingUp className="ml-1 inline h-3 w-3" />;
                    cls = "text-emerald-600";
                  } else if (diff < -0.005) {
                    arrow = <TrendingDown className="ml-1 inline h-3 w-3" />;
                    cls = "text-rose-600";
                  } else {
                    cls = "text-muted-foreground";
                  }
                }
                return (
                  <TableRow key={r.id}>
                    <TableCell className="font-medium">{r.name}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {r.planned != null ? formatMetric(r.planned, "percent") : "—"}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {r.realized != null ? formatMetric(r.realized, "percent") : "—"}
                    </TableCell>
                    <TableCell className={cn("text-right tabular-nums", cls)}>
                      {diff != null
                        ? `${diff > 0 ? "+" : ""}${(diff * 100).toFixed(1)}%`
                        : "—"}
                      {arrow}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}

// ────────────── Per-campaign: Top anúncios + Evolução temporal ──────────────

type CampaignDetail = {
  items: { sku: string; title: string; revenue: number; orders: number; units: number }[];
  series: { date: string; revenue: number; orders: number; units: number }[];
};

function TopItemsChart({ detail }: { detail: CampaignDetail | null }) {
  const [metric, setMetric] = useState<RankMetric>("revenue");
  const data = useMemo(() => {
    if (!detail) return [];
    return [...detail.items]
      .sort((a, b) => b[metric === "ordersCount" ? "orders" : metric] - a[metric === "ordersCount" ? "orders" : metric])
      .slice(0, 10)
      .map((i) => ({
        sku: i.sku,
        title: i.title,
        revenue: i.revenue,
        ordersCount: i.orders,
        units: i.units,
      }));
  }, [detail, metric]);

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between gap-3">
          <CardTitle className="text-base">Top anúncios da campanha</CardTitle>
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
            Sem vendas dos SKUs dessa campanha no período.
          </div>
        ) : (
          <div style={{ height: Math.max(180, data.length * 36 + 40) }}>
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
                  dataKey="sku"
                  width={120}
                  tick={{ fontSize: 11, fill: "var(--foreground)" }}
                />
                <RTooltip
                  formatter={(value) => {
                    const v = typeof value === "number" ? value : 0;
                    return [formatMetric(v, RANK_FORMAT[metric]), RANK_LABELS[metric]];
                  }}
                  cursor={{ fill: "var(--muted)" }}
                  labelFormatter={(label, payload) => {
                    const row = payload?.[0]?.payload as { title?: string } | undefined;
                    return row?.title ?? String(label);
                  }}
                />
                <Bar dataKey={metric} radius={[0, 4, 4, 0]}>
                  {data.map((_, i) => (
                    <Cell key={i} fill="var(--accent)" />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function CampaignSeriesChart({ detail }: { detail: CampaignDetail | null }) {
  const [metric, setMetric] = useState<RankMetric>("revenue");
  const seriesData = useMemo(() => {
    if (!detail) return [];
    return detail.series.map((p) => ({
      date: p.date,
      revenue: p.revenue,
      ordersCount: p.orders,
      units: p.units,
    }));
  }, [detail]);

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between gap-3">
          <CardTitle className="text-base">Evolução no período</CardTitle>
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
        {seriesData.length === 0 ? (
          <div className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">
            Sem série temporal pra mostrar.
          </div>
        ) : (
          <div style={{ height: 280 }}>
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={seriesData} margin={{ top: 12, right: 24, bottom: 4, left: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis
                  dataKey="date"
                  tick={{ fontSize: 10, fill: "var(--muted-foreground)" }}
                  tickFormatter={(d) => {
                    const [, m, day] = (d as string).split("-");
                    return `${day}/${m}`;
                  }}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                  tickFormatter={(v) => formatMetric(v, RANK_FORMAT[metric])}
                />
                <RTooltip
                  formatter={(value) => {
                    const v = typeof value === "number" ? value : 0;
                    return [formatMetric(v, RANK_FORMAT[metric]), RANK_LABELS[metric]];
                  }}
                  cursor={{ stroke: "var(--muted)" }}
                />
                <Line
                  type="monotone"
                  dataKey={metric}
                  stroke="var(--accent)"
                  strokeWidth={2}
                  dot={false}
                />
              </LineChart>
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

  // Filtro single da campanha pros dashboards "por campanha".
  const [selectedCampaignId, setSelectedCampaignId] = useState<string | null>(
    initial[0]?.id ?? null,
  );
  const [detail, setDetail] = useState<CampaignDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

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

  useEffect(() => {
    if (!selectedCampaignId) {
      setDetail(null);
      return;
    }
    let cancelled = false;
    setDetailLoading(true);
    const params = new URLSearchParams(rangeToQuery(range));
    fetch(`/api/campaigns/analytics/${selectedCampaignId}?${params.toString()}`)
      .then(async (res) => {
        if (!res.ok) throw new Error("Erro ao carregar campanha");
        return (await res.json()) as CampaignDetail;
      })
      .then((json) => {
        if (cancelled) return;
        setDetail(json);
      })
      .catch(() => {
        if (cancelled) return;
        setDetail(null);
      })
      .finally(() => {
        if (cancelled) return;
        setDetailLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedCampaignId, range]);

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

  const selectedCampaign = initial.find((c) => c.id === selectedCampaignId) ?? null;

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

      <SummaryHeader campaigns={filteredCampaigns} kpisMap={kpisMap} />

      <StaleCampaigns campaigns={filteredCampaigns} />

      <TopCampaignsChart campaigns={filteredCampaigns} kpisMap={kpisMap} />

      <MarginTable campaigns={filteredCampaigns} kpisMap={kpisMap} />

      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <CardTitle className="text-base">Análise por campanha</CardTitle>
            <div className="flex flex-col gap-1.5">
              <FilterLabel>Campanha</FilterLabel>
              <Select
                value={selectedCampaignId ?? ""}
                onValueChange={(v) => setSelectedCampaignId(v || null)}
              >
                <SelectTrigger className="w-[260px]">
                  <SelectValue>
                    {(v) => {
                      const c = initial.find((x) => x.id === v);
                      return c?.name ?? "Selecione";
                    }}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {initial.length === 0 ? (
                    <div className="px-2 py-1.5 text-xs text-muted-foreground">
                      Cadastre uma campanha primeiro
                    </div>
                  ) : (
                    initial.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name}
                      </SelectItem>
                    ))
                  )}
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardHeader>
        {selectedCampaign && (
          <CardContent>
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <StatusBadge
                status={
                  isCampaignStatus(selectedCampaign.status)
                    ? selectedCampaign.status
                    : "em_aberto"
                }
              />
              <span>· {selectedCampaign.itemsCount} itens cadastrados</span>
              {detailLoading && (
                <span className="ml-auto flex items-center gap-1">
                  <Loader2 className="h-3 w-3 animate-spin" /> carregando…
                </span>
              )}
            </div>
          </CardContent>
        )}
      </Card>

      <TopItemsChart detail={detail} />
      <CampaignSeriesChart detail={detail} />
    </div>
  );
}
