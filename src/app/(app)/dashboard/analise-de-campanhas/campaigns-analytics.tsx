"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, TrendingDown, TrendingUp } from "lucide-react";

import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { MultiSelectFilter } from "@/components/multi-select-filter";
import {
  CAMPAIGN_STATUSES,
  CAMPAIGN_STATUS_BADGE,
  CAMPAIGN_STATUS_LABELS,
  type CampaignStatus,
  isCampaignStatus,
} from "@/lib/campaigns";
import { formatMetric } from "@/lib/format";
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

type CampaignAnalytics = {
  id: string;
  name: string;
  productFamily: string | null;
  status: string;
  startDate: string;
  endDate: string | null;
  itemsCount: number;
  sellers: { id: string; name: string; active: boolean }[];
  kpis: Kpis;
};

type SellerOption = { id: string; name: string };

function formatDateBr(iso: string) {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y.slice(2)}`;
}

function MarginCompare({
  realized,
  planned,
}: {
  realized: number | null;
  planned: number | null;
}) {
  const realizedLabel = realized != null ? formatMetric(realized, "percent") : "—";
  const plannedLabel = planned != null ? formatMetric(planned, "percent") : "—";
  let trendIcon: React.ReactNode = null;
  let trendClass = "text-muted-foreground";
  if (realized != null && planned != null) {
    if (realized > planned + 0.005) {
      trendIcon = <TrendingUp className="h-3.5 w-3.5" />;
      trendClass = "text-emerald-600";
    } else if (realized < planned - 0.005) {
      trendIcon = <TrendingDown className="h-3.5 w-3.5" />;
      trendClass = "text-rose-600";
    }
  }
  return (
    <div className="space-y-0.5">
      <div className="text-xs text-muted-foreground">Margem realizada</div>
      <div className="flex items-center gap-1.5">
        <span className={cn("text-lg font-semibold tabular-nums", trendClass)}>
          {realizedLabel}
        </span>
        {trendIcon}
      </div>
      <div className="text-[11px] text-muted-foreground">
        planejada {plannedLabel}
      </div>
    </div>
  );
}

function KpiBlock({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <div className="space-y-0.5">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="text-lg font-semibold tabular-nums">{value}</div>
      {hint && <div className="text-[11px] text-muted-foreground">{hint}</div>}
    </div>
  );
}

function CampaignAnalyticsCard({ c }: { c: CampaignAnalytics }) {
  const status = isCampaignStatus(c.status) ? c.status : "em_aberto";
  const conversionLabel =
    c.kpis.conversion != null ? formatMetric(c.kpis.conversion, "percent") : "—";

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <Link
              href={`/cadastros/campanhas/${c.id}`}
              className="inline-flex items-center gap-1.5 hover:underline"
            >
              <CardTitle className="text-base">{c.name}</CardTitle>
              <ArrowUpRight className="h-3.5 w-3.5 text-muted-foreground" />
            </Link>
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <span
                className={cn(
                  "inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium",
                  CAMPAIGN_STATUS_BADGE[status],
                )}
              >
                {CAMPAIGN_STATUS_LABELS[status]}
              </span>
              {c.productFamily && <span>· {c.productFamily}</span>}
              <span>
                · {formatDateBr(c.startDate)} →{" "}
                {c.endDate ? formatDateBr(c.endDate) : "em aberto"}
              </span>
              <span>· {c.itemsCount} itens</span>
            </div>
            {c.sellers.length > 0 && (
              <div className="flex flex-wrap gap-1 pt-1">
                {c.sellers.map((s) => (
                  <span
                    key={s.id}
                    className="rounded-full border border-border bg-muted px-1.5 py-0.5 text-[10px]"
                  >
                    {s.name}
                    {!s.active && " (inativo)"}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4 xl:grid-cols-5">
          <KpiBlock
            label="Vendas realizadas"
            value={formatMetric(c.kpis.revenue, "currency")}
            hint={`${formatMetric(c.kpis.units, "number")} unidades`}
          />
          <KpiBlock
            label="Pedidos"
            value={formatMetric(c.kpis.ordersCount, "number")}
            hint={`${formatMetric(c.kpis.visits, "number")} visitas`}
          />
          <KpiBlock
            label="Conversão"
            value={conversionLabel}
            hint="pedidos / visitas"
          />
          <MarginCompare
            realized={c.kpis.realizedMargin}
            planned={c.kpis.plannedMargin}
          />
          <div className="col-span-2 space-y-0.5 md:col-span-1">
            <div className="text-xs text-muted-foreground">Top SKU</div>
            {c.kpis.topSku ? (
              <>
                <div className="truncate text-sm font-semibold" title={c.kpis.topSku.title}>
                  {c.kpis.topSku.sku}
                </div>
                <div className="text-[11px] text-muted-foreground">
                  {formatMetric(c.kpis.topSku.revenue, "currency")}
                </div>
              </>
            ) : (
              <div className="text-sm text-muted-foreground">—</div>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

export function CampaignsAnalytics({
  initial,
  sellers,
}: {
  initial: CampaignAnalytics[];
  sellers: SellerOption[];
}) {
  const [statusFilter, setStatusFilter] = useState<Set<CampaignStatus>>(new Set());
  const [sellerFilter, setSellerFilter] = useState<Set<string>>(new Set());

  const filtered = useMemo(() => {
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
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Filtros</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap items-end gap-3">
          <div className="flex flex-col gap-1.5">
            <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
              Status
            </span>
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
            <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
              Vendedor
            </span>
            <MultiSelectFilter
              options={sellers}
              selected={sellerFilter}
              onChange={setSellerFilter}
              placeholder="Todos os vendedores"
              width="w-[200px]"
              emptyMessage="Nenhum vendedor cadastrado"
            />
          </div>
          <div className="ml-auto text-xs text-muted-foreground">
            {filtered.length} de {initial.length}{" "}
            {initial.length === 1 ? "campanha" : "campanhas"}
          </div>
        </CardContent>
      </Card>

      {filtered.length === 0 ? (
        <div className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">
          {initial.length === 0
            ? "Nenhuma campanha cadastrada. Cadastre em /cadastros/campanhas."
            : "Nenhuma campanha bate com os filtros."}
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((c) => (
            <CampaignAnalyticsCard key={c.id} c={c} />
          ))}
        </div>
      )}
    </div>
  );
}
