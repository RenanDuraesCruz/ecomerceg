"use client";

import { Fragment, useEffect, useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowDown,
  ArrowDownRight,
  ArrowUp,
  ArrowUpDown,
  ArrowUpRight,
  ChevronDown,
  ChevronRight,
  ImageOff,
  Loader2,
  Minus,
} from "lucide-react";

import {
  Card,
  CardContent,
  CardDescription,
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
  daysSince,
  isCampaignStatus,
} from "@/lib/campaigns";
import { formatDelta, formatMetric, type DeltaDirection } from "@/lib/format";
import {
  COMPARE_LABELS,
  compareRange,
  PERIOD_LABELS,
  PERIOD_PRESETS,
  rangeFromPreset,
  rangeToQuery,
  type CompareOption,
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
  // Soma total de dias que a campanha passou em status=revisao (de todas as
  // passagens). null se nunca passou por revisão.
  revisaoDurationDays: number | null;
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

type DashboardView = "top-campaigns" | "review-aging" | "compare";

// Opções de período comparado pro comparativo. "none" não faz sentido aqui
// (sem comparação = dashboard vazio), então fica fora.
// Excluímos "none" (não faz sentido pro comparativo) e "year" (removido por
// decisão do produto — a base histórica é curta e a comparação YoY raramente
// agrega valor real pras campanhas).
type CompareKind = Exclude<CompareOption, "none" | "year">;
type CompareConfig = { option: CompareKind; custom?: DateRange };
const COMPARE_KINDS: CompareKind[] = ["previous", "custom"];

const VIEW_LABELS: Record<DashboardView, string> = {
  "top-campaigns": "Top campanhas",
  "review-aging": "Tempo em revisão",
  compare: "Comparativo de períodos",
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

function FlameBorder() {
  return (
    <span
      aria-hidden
      className="pointer-events-none absolute -bottom-3 -right-3 animate-flame select-none text-4xl leading-none drop-shadow-[0_0_6px_rgba(251,146,60,0.6)]"
    >
      🔥
    </span>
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
  const thumbSize = rank === 1 ? 80 : 72;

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
        <Thumbnail
          src={row.topSku?.thumbnail ?? null}
          alt={row.topSku?.title ?? row.name}
          size={thumbSize}
        />
        {rank === 1 && <FlameBorder />}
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
      .sort((a, b) => b.value - a.value);
  }, [campaigns, kpisMap, metric]);

  // Pódio só pra quem teve venda (TOP 1 com R$ 0 fica estranho).
  // O resto cai pras linhas — incluindo campanhas sem vendas no período.
  const withSales = data.filter((r) => r.value > 0);
  const podium = withSales.slice(0, 3);
  const podiumIds = new Set(podium.map((r) => r.id));
  const rest = data.filter((r) => !podiumIds.has(r.id));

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
                    rank={podium.length + i + 1}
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

// ────────────────────────────── Resumo (KPIs) ──────────────────────────────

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
    // Margem realizada ponderada por receita (apenas campanhas com margem)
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
    const realizedMargin =
      revenueWithMargin > 0 ? marginValueSum / revenueWithMargin : null;
    const conversion = visits > 0 ? orders / visits : null;
    return { revenue, units, orders, visits, realizedMargin, conversion };
  }, [campaigns, kpisMap]);

  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
      <SummaryCard label="Faturamento" value={formatMetric(agg.revenue, "currency")} />
      <SummaryCard label="Pedidos" value={formatMetric(agg.orders, "number")} />
      <SummaryCard label="Unidades" value={formatMetric(agg.units, "number")} />
      <SummaryCard label="Visitas" value={formatMetric(agg.visits, "number")} />
      <SummaryCard
        label="Conversão"
        value={agg.conversion != null ? formatMetric(agg.conversion, "percent") : "—"}
        hint="pedidos / visitas"
      />
      <SummaryCard
        label="Margem realizada"
        value={
          agg.realizedMargin != null ? formatMetric(agg.realizedMargin, "percent") : "—"
        }
        hint="ponderada por receita"
      />
    </div>
  );
}

// ─────────────────────── Tempo em revisão (kanban) ───────────────────────

// Faixas de tempo na etapa de revisão — escala neutra (gradiente sky), sem
// implicar gravidade. Revisão é só uma etapa do processo, não um problema.
const REVIEW_BUCKETS = [
  {
    key: "0-30",
    range: "Até 30 dias",
    min: 0,
    max: 30,
    header: "bg-sky-50 text-sky-900 border-sky-200 dark:bg-sky-950/40 dark:text-sky-100 dark:border-sky-900",
  },
  {
    key: "31-60",
    range: "31 a 60 dias",
    min: 31,
    max: 60,
    header: "bg-sky-100 text-sky-900 border-sky-200 dark:bg-sky-900/40 dark:text-sky-100 dark:border-sky-800",
  },
  {
    key: "61-90",
    range: "61 a 90 dias",
    min: 61,
    max: 90,
    header: "bg-sky-200 text-sky-950 border-sky-300 dark:bg-sky-800/50 dark:text-sky-50 dark:border-sky-700",
  },
  {
    key: "91+",
    range: "Mais de 90 dias",
    min: 91,
    max: Infinity,
    header: "bg-sky-300 text-sky-950 border-sky-400 dark:bg-sky-700/50 dark:text-sky-50 dark:border-sky-600",
  },
] as const;

function ReviewCampaignCard({
  campaign,
  days,
  revenue,
  mode = "current",
}: {
  campaign: CampaignRow;
  days: number;
  revenue: number;
  // "current": dias desde a entrada em revisão (ainda em revisão)
  // "completed": tempo total que passou em revisão antes de finalizar
  mode?: "current" | "completed";
}) {
  const visibleSellers = campaign.sellers.slice(0, 2);
  const extra = campaign.sellers.length - visibleSellers.length;
  const daysLabel =
    mode === "completed"
      ? `${days} ${days === 1 ? "dia" : "dias"} em revisão`
      : `há ${days} ${days === 1 ? "dia" : "dias"}`;
  return (
    <Link
      href={`/gestao/comercial/campanhas/anuncios/${campaign.id}`}
      className="block rounded-lg border bg-card p-3 transition-colors hover:border-accent hover:bg-muted/40"
    >
      <div className="text-sm font-medium leading-tight">{campaign.name}</div>
      {campaign.productFamily && (
        <div className="mt-0.5 text-[11px] text-muted-foreground">
          {campaign.productFamily}
        </div>
      )}
      <div className="mt-2 text-base font-semibold tabular-nums">
        {formatMetric(revenue, "currency")}
      </div>
      <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
        <span>{campaign.itemsCount} {campaign.itemsCount === 1 ? "item" : "itens"}</span>
        <span>{daysLabel}</span>
      </div>
      {visibleSellers.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1">
          {visibleSellers.map((s) => (
            <span
              key={s.id}
              className={cn(
                "inline-flex max-w-full items-center rounded-full border px-2 py-0.5 text-[10px]",
                s.active
                  ? "border-border bg-muted text-foreground"
                  : "border-dashed border-border bg-transparent text-muted-foreground",
              )}
            >
              <span className="truncate">{s.name}{!s.active && " (inativo)"}</span>
            </span>
          ))}
          {extra > 0 && (
            <span className="inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] text-muted-foreground">
              +{extra}
            </span>
          )}
        </div>
      )}
    </Link>
  );
}

// Header da coluna "Finalizadas (passaram por revisão)" — paleta slate pra
// diferenciar visualmente das 4 colunas de "em revisão" (família sky), sem
// implicar julgamento positivo/negativo.
const FINALIZED_HEADER =
  "bg-slate-100 text-slate-900 border-slate-200 dark:bg-slate-800/50 dark:text-slate-100 dark:border-slate-700";

function ReviewAgingBoard({
  campaigns,
  kpisMap,
}: {
  campaigns: CampaignRow[];
  kpisMap: Record<string, Kpis>;
}) {
  const reviewCampaigns = useMemo(
    () => campaigns.filter((c) => c.status === "revisao"),
    [campaigns],
  );

  const bucketed = useMemo(() => {
    const map = new Map<string, { campaign: CampaignRow; days: number; revenue: number }[]>();
    for (const b of REVIEW_BUCKETS) map.set(b.key, []);
    for (const c of reviewCampaigns) {
      const days = daysSince(c.statusChangedAt);
      const bucket = REVIEW_BUCKETS.find((b) => days >= b.min && days <= b.max);
      if (!bucket) continue;
      const revenue = kpisMap[c.id]?.revenue ?? 0;
      map.get(bucket.key)!.push({ campaign: c, days, revenue });
    }
    // Ordena cada coluna: mais antigo primeiro (descendente em dias)
    for (const arr of map.values()) arr.sort((a, b) => b.days - a.days);
    return map;
  }, [reviewCampaigns, kpisMap]);

  // Finalizadas que passaram por revisão em algum momento — sorted por tempo
  // total em revisão (desc), pra mostrar primeiro as que mais demoraram.
  const finalized = useMemo(
    () =>
      campaigns
        .filter((c) => c.status === "finalizada" && c.revisaoDurationDays != null)
        .map((c) => ({
          campaign: c,
          days: c.revisaoDurationDays!,
          revenue: kpisMap[c.id]?.revenue ?? 0,
        }))
        .sort((a, b) => b.days - a.days),
    [campaigns, kpisMap],
  );

  if (reviewCampaigns.length === 0 && finalized.length === 0) {
    return (
      <Card>
        <CardContent className="py-10 text-center text-sm text-muted-foreground">
          Nenhuma campanha em revisão ou finalizada após revisão.
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
      {REVIEW_BUCKETS.map((b) => {
        const items = bucketed.get(b.key) ?? [];
        return (
          <div key={b.key} className="flex flex-col gap-2">
            <div
              className={cn(
                "flex items-center justify-between rounded-md border px-3 py-2",
                b.header,
              )}
            >
              <div className="text-sm font-semibold leading-tight">{b.range}</div>
              <div className="text-lg font-bold tabular-nums">{items.length}</div>
            </div>
            <div className="flex flex-col gap-2">
              {items.length === 0 ? (
                <div className="rounded-md border border-dashed p-4 text-center text-xs text-muted-foreground">
                  Nenhuma campanha nessa faixa.
                </div>
              ) : (
                items.map(({ campaign, days, revenue }) => (
                  <ReviewCampaignCard
                    key={campaign.id}
                    campaign={campaign}
                    days={days}
                    revenue={revenue}
                  />
                ))
              )}
            </div>
          </div>
        );
      })}

      {/* 5ª coluna: finalizadas que passaram por revisão */}
      <div className="flex flex-col gap-2">
        <div
          className={cn(
            "flex items-center justify-between rounded-md border px-3 py-2",
            FINALIZED_HEADER,
          )}
        >
          <div>
            <div className="text-sm font-semibold leading-tight">Finalizadas</div>
            <div className="mt-0.5 text-[11px] opacity-80">passou por revisão</div>
          </div>
          <div className="text-lg font-bold tabular-nums">{finalized.length}</div>
        </div>
        <div className="flex flex-col gap-2">
          {finalized.length === 0 ? (
            <div className="rounded-md border border-dashed p-4 text-center text-xs text-muted-foreground">
              Nenhuma campanha finalizada que passou por revisão.
            </div>
          ) : (
            finalized.map(({ campaign, days, revenue }) => (
              <ReviewCampaignCard
                key={campaign.id}
                campaign={campaign}
                days={days}
                revenue={revenue}
                mode="completed"
              />
            ))
          )}
        </div>
      </div>
    </div>
  );
}

// ──────────────────────── Comparativo de períodos ────────────────────────

function DeltaIcon({ direction }: { direction: DeltaDirection }) {
  if (direction === "up") return <ArrowUpRight className="h-3 w-3 text-emerald-600" />;
  if (direction === "down") return <ArrowDownRight className="h-3 w-3 text-rose-600" />;
  return <Minus className="h-3 w-3 text-muted-foreground" />;
}

function DeltaBadge({ current, previous }: { current: number; previous: number }) {
  const { label, direction } = formatDelta(current, previous);
  return (
    <div className="mt-0.5 flex items-center justify-end gap-0.5 text-[10px]">
      <DeltaIcon direction={direction} />
      <span
        className={cn(
          direction === "up" && "text-emerald-600",
          direction === "down" && "text-rose-600",
          direction === "flat" && "text-muted-foreground",
        )}
      >
        {label}
      </span>
    </div>
  );
}

type MetricFormat = "currency" | "number" | "percent";
function ValueCell({
  value,
  previous,
  format,
  showDelta = true,
}: {
  value: number;
  previous: number;
  format: MetricFormat;
  showDelta?: boolean;
}) {
  return (
    <TableCell className="text-right tabular-nums">
      {formatMetric(value, format)}
      {showDelta && <DeltaBadge current={value} previous={previous} />}
    </TableCell>
  );
}

function StatusBadge({ status }: { status: string }) {
  const s = isCampaignStatus(status) ? status : null;
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium",
        s ? CAMPAIGN_STATUS_BADGE[s] : "border-border bg-muted text-foreground",
      )}
    >
      {s ? CAMPAIGN_STATUS_LABELS[s] : status}
    </span>
  );
}

type CompareSortKey =
  | "name"
  | "revenue"
  | "orders"
  | "avgPrice"
  | "units"
  | "visits"
  | "conversion";
type SortDir = "asc" | "desc";

const COMPARE_SORT_LABELS: Record<CompareSortKey, string> = {
  name: "Campanha",
  revenue: "Vendas Brutas",
  orders: "Qtd. Vendas",
  avgPrice: "Preço Médio",
  units: "Unidades",
  visits: "Visitas",
  conversion: "Conversão",
};

function CompareSortableHead({
  sortKey,
  sort,
  onToggle,
  align = "right",
}: {
  sortKey: CompareSortKey;
  sort: { key: CompareSortKey; dir: SortDir };
  onToggle: (k: CompareSortKey) => void;
  align?: "left" | "right";
}) {
  const active = sort.key === sortKey;
  const Icon = !active ? ArrowUpDown : sort.dir === "desc" ? ArrowDown : ArrowUp;
  return (
    <TableHead className={align === "right" ? "text-right" : ""}>
      <button
        type="button"
        onClick={() => onToggle(sortKey)}
        className={cn(
          "inline-flex select-none items-center gap-1 whitespace-nowrap transition-colors hover:text-foreground",
          active ? "text-foreground" : "text-muted-foreground",
        )}
      >
        {COMPARE_SORT_LABELS[sortKey]}
        <Icon className={cn("h-3 w-3 shrink-0", !active && "opacity-60")} />
      </button>
    </TableHead>
  );
}

type ItemDetail = {
  sku: string;
  title: string;
  externalItemId: string;
  thumbnail: string | null;
  revenue: number;
  units: number;
  orders: number;
  visits: number;
};
type CampaignDetail = { items: ItemDetail[] };

function itemMetrics(i: ItemDetail | undefined) {
  return {
    revenue: i?.revenue ?? 0,
    orders: i?.orders ?? 0,
    units: i?.units ?? 0,
    visits: i?.visits ?? 0,
    avgPrice: i && i.units > 0 ? i.revenue / i.units : 0,
    conversion: i && i.visits > 0 ? i.orders / i.visits : 0,
  };
}

function ComparativoTable({
  campaigns,
  kpisMap,
  kpisMapPrev,
  range,
  compare,
  compareConfig,
  onCompareChange,
}: {
  campaigns: CampaignRow[];
  kpisMap: Record<string, Kpis>;
  kpisMapPrev: Record<string, Kpis> | null;
  range: DateRange;
  compare: DateRange | null;
  compareConfig: CompareConfig;
  onCompareChange: (next: CompareConfig) => void;
}) {
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [details, setDetails] = useState<
    Record<string, { current: CampaignDetail; previous: CampaignDetail }>
  >({});
  const [loadingIds, setLoadingIds] = useState<Set<string>>(new Set());
  const [sort, setSort] = useState<{ key: CompareSortKey; dir: SortDir }>({
    key: "revenue",
    dir: "desc",
  });

  function toggleSort(key: CompareSortKey) {
    setSort((prev) =>
      prev.key === key
        ? { key, dir: prev.dir === "desc" ? "asc" : "desc" }
        : { key, dir: key === "name" ? "asc" : "desc" },
    );
  }

  // Invalida cache + colapsa tudo quando o período (atual ou comparado) muda.
  useEffect(() => {
    setDetails({});
    setExpanded(new Set());
  }, [range.from, range.to, compare?.from, compare?.to]);

  async function fetchDetail(id: string) {
    setLoadingIds((prev) => {
      const next = new Set(prev);
      next.add(id);
      return next;
    });
    try {
      const curParams = new URLSearchParams(rangeToQuery(range));
      const fetches: Promise<Response>[] = [
        fetch(`/api/campaigns/analytics/${id}?${curParams.toString()}`),
      ];
      if (compare) {
        const prevParams = new URLSearchParams(rangeToQuery(compare));
        fetches.push(fetch(`/api/campaigns/analytics/${id}?${prevParams.toString()}`));
      }
      const responses = await Promise.all(fetches);
      const [cur, prev] = await Promise.all(
        responses.map((r) => r.json() as Promise<CampaignDetail>),
      );
      setDetails((d) => ({
        ...d,
        [id]: { current: cur, previous: prev ?? { items: [] } },
      }));
    } catch {
      // silencioso — usuário fecha e tenta de novo
    } finally {
      setLoadingIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }
  }

  function toggle(id: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
        if (!details[id] && !loadingIds.has(id)) {
          fetchDetail(id);
        }
      }
      return next;
    });
  }

  const rows = useMemo(() => {
    function buildMetrics(k: Kpis | undefined) {
      return {
        revenue: k?.revenue ?? 0,
        orders: k?.ordersCount ?? 0,
        units: k?.units ?? 0,
        visits: k?.visits ?? 0,
        avgPrice: k && k.units > 0 ? k.revenue / k.units : 0,
        conversion: k && k.visits > 0 ? k.ordersCount / k.visits : 0,
      };
    }
    const list = campaigns.map((c) => ({
      c,
      cur: buildMetrics(kpisMap[c.id]),
      prev: buildMetrics(kpisMapPrev?.[c.id]),
    }));
    // Não filtra campanhas sem vendas: mostrar todas as filtradas pelos
    // filtros do topo, mesmo as com zero no período (relevante pra ver quais
    // estão paradas).
    const filtered = [...list];
    filtered.sort((a, b) => {
      if (sort.key === "name") {
        const cmp = a.c.name.localeCompare(b.c.name, "pt-BR");
        return sort.dir === "asc" ? cmp : -cmp;
      }
      const va = a.cur[sort.key];
      const vb = b.cur[sort.key];
      return sort.dir === "asc" ? va - vb : vb - va;
    });
    return filtered;
  }, [campaigns, kpisMap, kpisMapPrev, sort]);

  function fmtRange(r: DateRange) {
    const fmt = (d: Date) =>
      d.toLocaleDateString("pt-BR", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
      });
    return `${fmt(r.from)} – ${fmt(r.to)}`;
  }

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="text-base">Comparativo de períodos</CardTitle>
            <CardDescription className="text-xs">
              Resultado das campanhas no período. Ordenado por{" "}
              {COMPARE_SORT_LABELS[sort.key]} (
              {sort.key === "name"
                ? sort.dir === "asc"
                  ? "A → Z"
                  : "Z → A"
                : sort.dir === "desc"
                  ? "maior → menor"
                  : "menor → maior"}
              ).
            </CardDescription>
            <div className="mt-1 text-xs text-muted-foreground">
              Atual:{" "}
              <span className="font-medium text-foreground">{fmtRange(range)}</span>
              {compare && (
                <>
                  {" "}· Comparado:{" "}
                  <span className="font-medium text-foreground">{fmtRange(compare)}</span>
                </>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <div className="flex flex-col gap-1">
              <span className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                Comparar com
              </span>
              <Select
                value={compareConfig.option}
                onValueChange={(v) => {
                  const next = v as CompareKind;
                  // Ao trocar pra "custom" sem datas setadas ainda, pré-popula
                  // com o período anterior — caso contrário, o popover não
                  // teria value inicial e o user não conseguiria abrir.
                  if (next === "custom" && !compareConfig.custom) {
                    const fallback = compareRange(range, "previous");
                    if (fallback) {
                      onCompareChange({ option: "custom", custom: fallback });
                      return;
                    }
                  }
                  onCompareChange({ ...compareConfig, option: next });
                }}
              >
                <SelectTrigger size="sm" className="w-[180px]">
                  <SelectValue>
                    {(v) => COMPARE_LABELS[v as CompareOption] ?? "Selecione"}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {COMPARE_KINDS.map((k) => (
                    <SelectItem key={k} value={k}>
                      {COMPARE_LABELS[k]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {compareConfig.option === "custom" && compareConfig.custom && (
              <div className="flex flex-col gap-1">
                <span className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                  Datas
                </span>
                <DateRangePopover
                  value={compareConfig.custom}
                  onChange={(custom) => onCompareChange({ ...compareConfig, custom })}
                />
              </div>
            )}
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {rows.length === 0 ? (
          <div className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">
            Sem campanhas com vendas em nenhum dos dois períodos.
          </div>
        ) : (
          <Table className="w-full text-xs [&_td]:py-2 [&_th]:h-9 [&_th]:px-2 [&_td]:px-2">
            <TableHeader>
              <TableRow>
                <TableHead className="w-[28px] min-w-[28px] p-0"></TableHead>
                <CompareSortableHead
                  sortKey="name"
                  sort={sort}
                  onToggle={toggleSort}
                  align="left"
                />
                <CompareSortableHead sortKey="revenue" sort={sort} onToggle={toggleSort} />
                <CompareSortableHead sortKey="orders" sort={sort} onToggle={toggleSort} />
                <CompareSortableHead sortKey="avgPrice" sort={sort} onToggle={toggleSort} />
                <CompareSortableHead sortKey="units" sort={sort} onToggle={toggleSort} />
                <CompareSortableHead sortKey="visits" sort={sort} onToggle={toggleSort} />
                <CompareSortableHead sortKey="conversion" sort={sort} onToggle={toggleSort} />
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map(({ c, cur, prev }) => {
                const isExpanded = expanded.has(c.id);
                const isLoading = loadingIds.has(c.id);
                const detail = details[c.id];
                return (
                  <Fragment key={c.id}>
                    <TableRow>
                      <TableCell className="p-0 text-center align-middle">
                        <button
                          type="button"
                          onClick={() => toggle(c.id)}
                          aria-label={isExpanded ? "Recolher" : "Expandir"}
                          className="inline-flex h-7 w-7 items-center justify-center rounded hover:bg-muted"
                        >
                          {isExpanded ? (
                            <ChevronDown className="h-4 w-4" />
                          ) : (
                            <ChevronRight className="h-4 w-4" />
                          )}
                        </button>
                      </TableCell>
                      <TableCell>
                        <Link
                          href={`/gestao/comercial/campanhas/anuncios/${c.id}`}
                          className="flex flex-col gap-1 hover:underline"
                        >
                          <span className="font-medium">{c.name}</span>
                          <span>
                            <StatusBadge status={c.status} />
                          </span>
                        </Link>
                      </TableCell>
                      <ValueCell value={cur.revenue} previous={prev.revenue} format="currency" />
                      <ValueCell value={cur.orders} previous={prev.orders} format="number" />
                      <ValueCell value={cur.avgPrice} previous={prev.avgPrice} format="currency" />
                      <ValueCell value={cur.units} previous={prev.units} format="number" />
                      <ValueCell value={cur.visits} previous={prev.visits} format="number" />
                      <ValueCell value={cur.conversion} previous={prev.conversion} format="percent" />
                    </TableRow>

                    {isExpanded && isLoading && (
                      <TableRow>
                        <TableCell colSpan={8} className="bg-muted/40 text-center text-muted-foreground">
                          <span className="inline-flex items-center gap-1.5 text-xs">
                            <Loader2 className="h-3 w-3 animate-spin" />
                            carregando itens…
                          </span>
                        </TableCell>
                      </TableRow>
                    )}

                    {isExpanded && !isLoading && detail && detail.current.items.length === 0 && (
                      <TableRow>
                        <TableCell colSpan={8} className="bg-muted/40 text-center text-xs text-muted-foreground">
                          Nenhum item com venda nessa campanha no período atual.
                        </TableCell>
                      </TableRow>
                    )}

                    {isExpanded && !isLoading && detail &&
                      detail.current.items.map((item) => {
                        const prevItem = detail.previous.items.find(
                          (p) => p.sku === item.sku,
                        );
                        const m = itemMetrics(item);
                        const pm = itemMetrics(prevItem);
                        return (
                          <TableRow key={`${c.id}:${item.sku}`} className="bg-muted/30">
                            <TableCell className="p-0"></TableCell>
                            <TableCell>
                              <div className="flex items-center gap-2 pl-2">
                                <Thumbnail
                                  src={item.thumbnail}
                                  alt={item.title}
                                  size={36}
                                />
                                <div className="min-w-0 flex-1">
                                  <div className="truncate text-xs font-medium">
                                    {item.title}
                                  </div>
                                  <div className="truncate text-[10px] text-muted-foreground">
                                    {item.sku} · {item.externalItemId}
                                  </div>
                                </div>
                              </div>
                            </TableCell>
                            <ValueCell value={m.revenue} previous={pm.revenue} format="currency" />
                            <ValueCell value={m.orders} previous={pm.orders} format="number" />
                            <ValueCell value={m.avgPrice} previous={pm.avgPrice} format="currency" />
                            <ValueCell value={m.units} previous={pm.units} format="number" />
                            <ValueCell value={m.visits} previous={pm.visits} format="number" />
                            <ValueCell value={m.conversion} previous={pm.conversion} format="percent" />
                          </TableRow>
                        );
                      })}
                  </Fragment>
                );
              })}
            </TableBody>
          </Table>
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
  const [campaignFilter, setCampaignFilter] = useState<Set<string>>(new Set());

  const statusOptions = useMemo(
    () => CAMPAIGN_STATUSES.map((s) => ({ id: s, name: CAMPAIGN_STATUS_LABELS[s] })),
    [],
  );
  const campaignOptions = useMemo(
    () => initial.map((c) => ({ id: c.id, name: c.name })),
    [initial],
  );
  const [kpisMap, setKpisMap] = useState<Record<string, Kpis>>({});
  const [kpisMapPrev, setKpisMapPrev] = useState<Record<string, Kpis> | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingPrev, setLoadingPrev] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<DashboardView>("top-campaigns");
  const [compareConfig, setCompareConfig] = useState<CompareConfig>({
    option: "previous",
  });

  const range = useMemo(
    () => rangeFromPreset(period.preset, period.custom),
    [period],
  );

  // Período comparado, escolhido pelo usuário dentro do Comparativo.
  // - "previous": mesma duração imediatamente antes
  // - "year": mesmo intervalo no ano anterior
  // - "custom": datas livres
  const previousRange = useMemo(
    () => compareRange(range, compareConfig.option, compareConfig.custom),
    [range, compareConfig],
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

  // Fetch do período anterior — só quando o usuário entra na view de
  // comparativo. Evita chamadas extras pra quem não precisa.
  useEffect(() => {
    if (view !== "compare" || !previousRange) {
      setKpisMapPrev(null);
      return;
    }
    let cancelled = false;
    setLoadingPrev(true);
    const params = new URLSearchParams(rangeToQuery(previousRange));
    fetch(`/api/campaigns/analytics?${params.toString()}`)
      .then(async (res) => {
        if (!res.ok) throw new Error("Erro ao carregar período anterior");
        return (await res.json()) as { kpis: Record<string, Kpis> };
      })
      .then((json) => {
        if (cancelled) return;
        setKpisMapPrev(json.kpis);
      })
      .catch(() => {
        if (cancelled) return;
        setKpisMapPrev({});
      })
      .finally(() => {
        if (cancelled) return;
        setLoadingPrev(false);
      });
    return () => {
      cancelled = true;
    };
  }, [view, previousRange]);

  const filteredCampaigns = useMemo(() => {
    return initial.filter((c) => {
      if (campaignFilter.size > 0 && !campaignFilter.has(c.id)) return false;
      if (statusFilter.size > 0 && !statusFilter.has(c.status)) return false;
      if (sellerFilter.size > 0) {
        const hit = c.sellers.some((s) => sellerFilter.has(s.id));
        if (!hit) return false;
      }
      return true;
    });
  }, [initial, campaignFilter, statusFilter, sellerFilter]);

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

          <div className="flex flex-col gap-1.5">
            <FilterLabel>Campanhas</FilterLabel>
            <MultiSelectFilter
              options={campaignOptions}
              selected={campaignFilter}
              onChange={setCampaignFilter}
              placeholder="Todas as campanhas"
              width="w-[220px]"
              emptyMessage="Nenhuma campanha cadastrada"
            />
          </div>

          <div className="ml-auto flex items-center gap-3 text-xs text-muted-foreground">
            {(loading || loadingPrev) && (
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
      {view === "review-aging" && (
        <ReviewAgingBoard campaigns={filteredCampaigns} kpisMap={kpisMap} />
      )}
      {view === "compare" && (
        <ComparativoTable
          campaigns={filteredCampaigns}
          kpisMap={kpisMap}
          kpisMapPrev={kpisMapPrev}
          range={range}
          compare={previousRange}
          compareConfig={compareConfig}
          onCompareChange={setCompareConfig}
        />
      )}
    </div>
  );
}
