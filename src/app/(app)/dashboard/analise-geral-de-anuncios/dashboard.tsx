"use client";

import { useEffect, useMemo, useState } from "react";
import { Loader2, Search } from "lucide-react";

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { MultiSelectFilter } from "@/components/multi-select-filter";
import {
  METRIC_KEYS,
  METRICS,
  pointWithDerived,
  type MetricKey,
  type MetricTotals,
} from "@/lib/metrics";
import {
  compareRange,
  rangeFromPreset,
  rangeToQuery,
  type DateRange,
} from "@/lib/period";
import {
  PROVIDER_LABELS,
  type IntegrationProvider,
} from "@/lib/integrations";

import { ItemsPerformance } from "./items-performance";
import { MetricCard } from "./metric-card";
import { MetricChart } from "./metric-chart";
import { PeriodPicker, type PeriodState } from "./period-picker";

export type AccountOption = { id: string; label: string; provider: string };
export type CampaignOption = { id: string; name: string; status: string };
export type SellerOption = { id: string; name: string };

type ApiResponse = {
  series: ReturnType<typeof pointWithDerived>[];
  totals: MetricTotals;
  compareSeries: ReturnType<typeof pointWithDerived>[] | null;
  compareTotals: MetricTotals | null;
};

const initialCustom: DateRange = (() => {
  // Default da janela "personalizado" termina em ontem — alinhado ao corte
  // dos ranges relativos, ver PERIOD_LABELS em src/lib/period.ts.
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  return { from: yesterday, to: yesterday };
})();

function fmtDateRange(r: DateRange): string {
  const fmt = (d: Date) =>
    d.toLocaleDateString("pt-BR", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    });
  return `${fmt(r.from)} – ${fmt(r.to)}`;
}

function DateRangeBanner({
  range,
  compare,
}: {
  range: DateRange;
  compare: DateRange | null;
}) {
  return (
    <div className="text-xs text-muted-foreground">
      Atual:{" "}
      <span className="font-medium text-foreground">{fmtDateRange(range)}</span>
      {compare && (
        <>
          {" "}· Comparado:{" "}
          <span className="font-medium text-foreground">{fmtDateRange(compare)}</span>
        </>
      )}
    </div>
  );
}

const initialCustomCompare: DateRange = (() => {
  // Default do comparativo personalizado: 7 dias antes do "yesterday" inicial.
  const end = new Date();
  end.setDate(end.getDate() - 8);
  const start = new Date();
  start.setDate(start.getDate() - 14);
  return { from: start, to: end };
})();

function FilterLabel({ children }: { children: React.ReactNode }) {
  return (
    <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
      {children}
    </span>
  );
}

export function AnaliseDashboard({
  accounts,
  campaigns,
  sellers,
}: {
  accounts: AccountOption[];
  campaigns: CampaignOption[];
  sellers: SellerOption[];
}) {
  const [period, setPeriod] = useState<PeriodState>({
    preset: "7d",
    custom: initialCustom,
    compare: "previous",
    customCompare: initialCustomCompare,
  });
  const [accountIds, setAccountIds] = useState<Set<string>>(new Set());
  const [sellerIds, setSellerIds] = useState<Set<string>>(new Set());
  const [campaignIds, setCampaignIds] = useState<Set<string>>(new Set());
  const [sku, setSku] = useState("");
  const [debouncedSku, setDebouncedSku] = useState("");
  const [selectedMetrics, setSelectedMetrics] = useState<MetricKey[]>([
    "grossSales",
  ]);
  const [data, setData] = useState<ApiResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Debounce SKU input.
  useEffect(() => {
    const t = setTimeout(() => setDebouncedSku(sku.trim()), 300);
    return () => clearTimeout(t);
  }, [sku]);

  const range = useMemo(() => rangeFromPreset(period.preset, period.custom), [period]);
  const compare = useMemo(
    () => compareRange(range, period.compare, period.customCompare),
    [range, period.compare, period.customCompare],
  );

  const accountOptions = useMemo(
    () =>
      accounts.map((a) => ({
        id: a.id,
        name: `${PROVIDER_LABELS[a.provider as IntegrationProvider] ?? a.provider} · ${a.label}`,
      })),
    [accounts],
  );

  const accountPresets = useMemo(() => {
    const byProvider = new Map<string, string[]>();
    for (const a of accounts) {
      const list = byProvider.get(a.provider) ?? [];
      list.push(a.id);
      byProvider.set(a.provider, list);
    }
    return Array.from(byProvider.entries()).map(([provider, ids]) => ({
      label: `Todas ${PROVIDER_LABELS[provider as IntegrationProvider] ?? provider}`,
      ids,
    }));
  }, [accounts]);

  const campaignOptions = useMemo(
    () => campaigns.map((c) => ({ id: c.id, name: c.name })),
    [campaigns],
  );

  const accountsCsv = useMemo(
    () => (accountIds.size > 0 ? Array.from(accountIds).join(",") : null),
    [accountIds],
  );
  const sellersCsv = useMemo(
    () => (sellerIds.size > 0 ? Array.from(sellerIds).join(",") : null),
    [sellerIds],
  );
  const campaignsCsv = useMemo(
    () => (campaignIds.size > 0 ? Array.from(campaignIds).join(",") : null),
    [campaignIds],
  );

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    const params = new URLSearchParams(rangeToQuery(range));
    if (debouncedSku) params.set("sku", debouncedSku);
    if (accountsCsv) params.set("accountId", accountsCsv);
    if (sellersCsv) params.set("sellerId", sellersCsv);
    if (campaignsCsv) params.set("campaignId", campaignsCsv);
    if (compare) {
      const cq = rangeToQuery(compare);
      params.set("compareFrom", cq.from);
      params.set("compareTo", cq.to);
    }

    fetch(`/api/metrics?${params.toString()}`)
      .then(async (res) => {
        if (!res.ok) throw new Error("Erro ao carregar métricas");
        return (await res.json()) as ApiResponse;
      })
      .then((json) => {
        if (cancelled) return;
        setData(json);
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
  }, [range, compare, debouncedSku, accountsCsv, sellersCsv, campaignsCsv]);

  function toggleMetric(key: MetricKey) {
    setSelectedMetrics((current) => {
      if (current.includes(key)) {
        return current.filter((k) => k !== key);
      }
      // Limit to 2 simultaneous metrics for chart readability.
      if (current.length === 2) {
        return [current[1], key];
      }
      return [...current, key];
    });
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Filtros</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap items-end gap-3">
          <PeriodPicker value={period} onChange={setPeriod} />

          <div className="flex flex-col gap-1.5">
            <FilterLabel>Loja</FilterLabel>
            <MultiSelectFilter
              options={accountOptions}
              selected={accountIds}
              onChange={setAccountIds}
              placeholder="Todas as lojas"
              width="w-[220px]"
              emptyMessage="Nenhuma conta conectada"
              presets={accountPresets}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <FilterLabel>Vendedor</FilterLabel>
            <MultiSelectFilter
              options={sellers}
              selected={sellerIds}
              onChange={setSellerIds}
              placeholder="Todos os vendedores"
              width="w-[180px]"
              emptyMessage="Cadastre vendedores em /gestao/comercial/vendedores"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <FilterLabel>Campanha</FilterLabel>
            <MultiSelectFilter
              options={campaignOptions}
              selected={campaignIds}
              onChange={setCampaignIds}
              placeholder="Todos os anúncios"
              width="w-[220px]"
              emptyMessage="Nenhuma campanha cadastrada"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <FilterLabel>SKU</FilterLabel>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={sku}
                onChange={(e) => setSku(e.target.value)}
                placeholder="Buscar SKU"
                className="w-[220px] pl-9"
              />
            </div>
          </div>

          {loading && (
            <span className="ml-auto flex items-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="h-3 w-3 animate-spin" />
              atualizando…
            </span>
          )}
        </CardContent>
      </Card>

      <DateRangeBanner range={range} compare={compare} />

      {error && (
        <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
          {error}
        </div>
      )}

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4 2xl:grid-cols-4">
        {METRIC_KEYS.map((key) => (
          <MetricCard
            key={key}
            meta={METRICS[key]}
            value={data?.totals[key] ?? 0}
            previousValue={data?.compareTotals?.[key] ?? null}
            selected={selectedMetrics.includes(key)}
            onToggle={() => toggleMetric(key)}
          />
        ))}
      </div>

      <DateRangeBanner range={range} compare={compare} />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            {selectedMetrics.length === 0
              ? "Linha do tempo"
              : selectedMetrics.map((k) => METRICS[k].label).join(" × ")}
          </CardTitle>
          <CardDescription className="text-xs">
            Clique em até dois cards para sobrepor curvas.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <MetricChart series={data?.series ?? []} selected={selectedMetrics} />
        </CardContent>
      </Card>

      <DateRangeBanner range={range} compare={compare} />

      <ItemsPerformance
        range={range}
        accountsCsv={accountsCsv}
        sellersCsv={sellersCsv}
        campaignsCsv={campaignsCsv}
        sku={debouncedSku}
        compare={compare}
      />
    </div>
  );
}
