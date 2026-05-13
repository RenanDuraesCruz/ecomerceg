"use client";

import { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import { ImageOff, Loader2 } from "lucide-react";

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
  CAMPAIGN_STATUS_LABELS,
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
  topSku: {
    sku: string;
    title: string;
    revenue: number;
    thumbnail: string | null;
  } | null;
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

type RankRow = {
  id: string;
  name: string;
  value: number;
  topSku: { sku: string; title: string; revenue: number; thumbnail: string | null } | null;
};

// Estilos das medalhas — ouro, prata, bronze.
const MEDAL_STYLES = [
  {
    badge:
      "bg-gradient-to-br from-amber-300 to-amber-500 text-amber-950 border-amber-400 shadow-amber-200/60 dark:from-amber-400 dark:to-amber-600 dark:text-amber-50 dark:border-amber-500 dark:shadow-amber-900/40",
    card:
      "border-amber-400/70 bg-gradient-to-br from-amber-50 via-background to-background dark:from-amber-950/30 dark:via-background",
    accent: "text-amber-600 dark:text-amber-400",
  },
  {
    badge:
      "bg-gradient-to-br from-slate-200 to-slate-400 text-slate-900 border-slate-300 shadow-slate-200/60 dark:from-slate-400 dark:to-slate-600 dark:text-slate-50 dark:border-slate-500 dark:shadow-slate-800/40",
    card:
      "border-slate-300/70 bg-gradient-to-br from-slate-50 via-background to-background dark:from-slate-900/40 dark:via-background",
    accent: "text-slate-500 dark:text-slate-300",
  },
  {
    badge:
      "bg-gradient-to-br from-orange-300 to-orange-600 text-orange-950 border-orange-400 shadow-orange-200/60 dark:from-orange-500 dark:to-orange-700 dark:text-orange-50 dark:border-orange-600 dark:shadow-orange-900/40",
    card:
      "border-orange-400/70 bg-gradient-to-br from-orange-50 via-background to-background dark:from-orange-950/30 dark:via-background",
    accent: "text-orange-600 dark:text-orange-400",
  },
] as const;

function Thumbnail({
  src,
  alt,
  size,
}: {
  src: string | null;
  alt: string;
  size: number;
}) {
  if (!src) {
    return (
      <div
        className="flex shrink-0 items-center justify-center rounded-md border border-dashed bg-muted text-muted-foreground"
        style={{ width: size, height: size }}
      >
        <ImageOff className="h-1/3 w-1/3" />
      </div>
    );
  }
  return (
    <Image
      src={src}
      alt={alt}
      width={size}
      height={size}
      unoptimized
      className="shrink-0 rounded-md border bg-muted object-cover"
      style={{ width: size, height: size }}
    />
  );
}

// Cores do flame, do tip (brilhante) à base (escura).
const PF_COLORS = {
  TIP: "#fef3c7",
  Y: "#facc15",
  O: "#f97316",
  D: "#ea580c",
  R: "#b91c1c",
  K: "#7c2d12",
} as const;

// "Pixel art" do flame apontando pra cima — 5 art-pixels wide × 8 tall.
// Cada linha define x0 (start), x1 (end exclusive), e cor.
const FLAME_UP_ROWS: { y: number; x0: number; x1: number; c: string }[] = [
  { y: 0, x0: 2, x1: 3, c: PF_COLORS.TIP }, // tip
  { y: 1, x0: 1, x1: 4, c: PF_COLORS.Y },
  { y: 2, x0: 0, x1: 5, c: PF_COLORS.Y },
  { y: 3, x0: 0, x1: 5, c: PF_COLORS.O },
  { y: 4, x0: 0, x1: 5, c: PF_COLORS.O },
  { y: 5, x0: 0, x1: 5, c: PF_COLORS.D },
  { y: 6, x0: 1, x1: 4, c: PF_COLORS.R }, // waist
  { y: 7, x0: 0, x1: 5, c: PF_COLORS.K }, // base
];

type PfPixel = { x: number; y: number; c: string };
function expand(rows: typeof FLAME_UP_ROWS): PfPixel[] {
  const out: PfPixel[] = [];
  for (const r of rows) {
    for (let x = r.x0; x < r.x1; x++) out.push({ x, y: r.y, c: r.c });
  }
  return out;
}
const FLAME_UP = expand(FLAME_UP_ROWS);
const FLAME_DOWN = FLAME_UP.map((p) => ({ ...p, y: 7 - p.y }));
const FLAME_LEFT = FLAME_UP.map((p) => ({ x: p.y, y: p.x, c: p.c }));
const FLAME_RIGHT = FLAME_LEFT.map((p) => ({ ...p, x: 7 - p.x }));

// Cada art-pixel = ART svg units (= ART screen px). Aumentar pra flames maiores.
const ART = 2;
const FW = 5; // art-pixels (flame width na orientação "up")
const FH = 8; // art-pixels (flame height na orientação "up")

function FlameBorder({ size }: { size: number }) {
  const pad = FH * ART; // padding suficiente pra acomodar a altura do flame
  const total = size + 2 * pad;
  const N = 6; // 6 flames por aresta
  const step = size / N;
  const centers = Array.from(
    { length: N },
    (_, i) => pad + step / 2 + i * step,
  );

  const halfW = (FW * ART) / 2;
  const halfH = (FW * ART) / 2; // pros lados (rotacionado), "width" usa FW também

  return (
    <svg
      aria-hidden
      className="pointer-events-none absolute pixel-flame-svg"
      style={{ width: total, height: total, top: -pad, left: -pad }}
      viewBox={`0 0 ${total} ${total}`}
      shapeRendering="crispEdges"
    >
      <g className="pf-strip pf-strip--top">
        {centers.map((cx) =>
          FLAME_UP.map((p, i) => (
            <rect
              key={`t${cx}-${i}`}
              x={cx - halfW + p.x * ART}
              y={pad - FH * ART + p.y * ART}
              width={ART}
              height={ART}
              fill={p.c}
            />
          )),
        )}
      </g>
      <g className="pf-strip pf-strip--bottom">
        {centers.map((cx) =>
          FLAME_DOWN.map((p, i) => (
            <rect
              key={`b${cx}-${i}`}
              x={cx - halfW + p.x * ART}
              y={pad + size + p.y * ART}
              width={ART}
              height={ART}
              fill={p.c}
            />
          )),
        )}
      </g>
      <g className="pf-strip pf-strip--left">
        {centers.map((cy) =>
          FLAME_LEFT.map((p, i) => (
            <rect
              key={`l${cy}-${i}`}
              x={pad - FH * ART + p.x * ART}
              y={cy - halfH + p.y * ART}
              width={ART}
              height={ART}
              fill={p.c}
            />
          )),
        )}
      </g>
      <g className="pf-strip pf-strip--right">
        {centers.map((cy) =>
          FLAME_RIGHT.map((p, i) => (
            <rect
              key={`r${cy}-${i}`}
              x={pad + size + p.x * ART}
              y={cy - halfH + p.y * ART}
              width={ART}
              height={ART}
              fill={p.c}
            />
          )),
        )}
      </g>
    </svg>
  );
}

function PodiumCard({
  rank,
  row,
  metric,
}: {
  rank: 1 | 2 | 3;
  row: RankRow;
  metric: RankMetric;
}) {
  const style = MEDAL_STYLES[rank - 1];
  const thumbSize = rank === 1 ? 96 : 72;

  return (
    <div
      className={cn(
        "relative flex items-center gap-4 overflow-hidden rounded-xl border p-4",
        style.card,
      )}
    >
      <div
        className={cn(
          "flex shrink-0 flex-col items-center justify-center rounded-lg border px-3 py-2 text-center shadow-sm",
          style.badge,
        )}
      >
        <div className="text-[10px] font-bold uppercase tracking-widest leading-none">
          Top
        </div>
        <div className="text-2xl font-black leading-none">{rank}</div>
      </div>

      <div className="relative shrink-0">
        {rank === 1 && <FlameBorder size={thumbSize} />}
        <div className="relative">
          <Thumbnail
            src={row.topSku?.thumbnail ?? null}
            alt={row.topSku?.title ?? row.name}
            size={thumbSize}
          />
        </div>
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="truncate text-base font-semibold leading-tight">
          {row.name}
        </div>
        <div className={cn("text-2xl font-bold tabular-nums", style.accent)}>
          {formatMetric(row.value, RANK_FORMAT[metric])}
        </div>
        {row.topSku && (
          <div className="truncate text-xs text-muted-foreground">
            Mais vendido:{" "}
            <span className="text-foreground">{row.topSku.title}</span>
          </div>
        )}
      </div>
    </div>
  );
}

function RankRowItem({
  rank,
  row,
  metric,
}: {
  rank: number;
  row: RankRow;
  metric: RankMetric;
}) {
  return (
    <div className="flex items-center gap-3 rounded-lg border border-border/70 bg-card px-3 py-2">
      <div className="w-7 shrink-0 text-center text-sm font-semibold text-muted-foreground tabular-nums">
        {rank}
      </div>
      <Thumbnail
        src={row.topSku?.thumbnail ?? null}
        alt={row.topSku?.title ?? row.name}
        size={40}
      />
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-medium">{row.name}</div>
        {row.topSku && (
          <div className="truncate text-[11px] text-muted-foreground">
            {row.topSku.title}
          </div>
        )}
      </div>
      <div className="shrink-0 text-sm font-semibold tabular-nums">
        {formatMetric(row.value, RANK_FORMAT[metric])}
      </div>
    </div>
  );
}

function TopCampaignsChart({
  campaigns,
  kpisMap,
}: {
  campaigns: CampaignRow[];
  kpisMap: Record<string, Kpis>;
}) {
  const [metric, setMetric] = useState<RankMetric>("revenue");

  const data = useMemo<RankRow[]>(() => {
    return campaigns
      .map((c) => {
        const k = kpisMap[c.id];
        const all = {
          revenue: k?.revenue ?? 0,
          ordersCount: k?.ordersCount ?? 0,
          units: k?.units ?? 0,
        };
        return {
          id: c.id,
          name: c.name,
          value: all[metric],
          topSku: k?.topSku ?? null,
        };
      })
      .filter((r) => r.value > 0)
      .sort((a, b) => b.value - a.value)
      .slice(0, 10);
  }, [campaigns, kpisMap, metric]);

  const podium = data.slice(0, 3);
  const rest = data.slice(3);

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
          <div className="space-y-4">
            <div className="space-y-3">
              {podium.map((row, i) => (
                <PodiumCard
                  key={row.id}
                  rank={(i + 1) as 1 | 2 | 3}
                  row={row}
                  metric={metric}
                />
              ))}
            </div>
            {rest.length > 0 && (
              <div className="space-y-1.5 pt-1">
                {rest.map((row, i) => (
                  <RankRowItem
                    key={row.id}
                    rank={i + 4}
                    row={row}
                    metric={metric}
                  />
                ))}
              </div>
            )}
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
  const [statusFilter, setStatusFilter] = useState<Set<string>>(new Set());
  const [sellerFilter, setSellerFilter] = useState<Set<string>>(new Set());

  const statusOptions = useMemo(
    () => CAMPAIGN_STATUSES.map((s) => ({ id: s, name: CAMPAIGN_STATUS_LABELS[s] })),
    [],
  );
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
      if (statusFilter.size > 0 && !statusFilter.has(c.status)) return false;
      if (sellerFilter.size > 0) {
        const hit = c.sellers.some((s) => sellerFilter.has(s.id));
        if (!hit) return false;
      }
      return true;
    });
  }, [initial, statusFilter, sellerFilter]);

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
            <MultiSelectFilter
              options={statusOptions}
              selected={statusFilter}
              onChange={setStatusFilter}
              placeholder="Todos os status"
              width="w-[200px]"
            />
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
