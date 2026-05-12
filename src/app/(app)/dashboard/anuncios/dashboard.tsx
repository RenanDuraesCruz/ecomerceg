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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { CAMPAIGN_STATUS_LABELS, isCampaignStatus } from "@/lib/campaigns";

import { AccountFilter, ALL_ACCOUNTS, type AccountOption } from "./account-filter";
import { ItemsPerformance } from "./items-performance";
import { MetricCard } from "./metric-card";
import { MetricChart } from "./metric-chart";
import { PeriodPicker, type PeriodState } from "./period-picker";

const ALL_CAMPAIGNS = "__all__";
const ALL_SELLERS = "__all__";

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

const initialCustomCompare: DateRange = (() => {
  // Default do comparativo personalizado: 7 dias antes do "yesterday" inicial.
  const end = new Date();
  end.setDate(end.getDate() - 8);
  const start = new Date();
  start.setDate(start.getDate() - 14);
  return { from: start, to: end };
})();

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
    compare: "none",
    customCompare: initialCustomCompare,
  });
  const [accountId, setAccountId] = useState<string>(ALL_ACCOUNTS);
  const [sellerId, setSellerId] = useState<string>(ALL_SELLERS);
  const [campaignId, setCampaignId] = useState<string>(ALL_CAMPAIGNS);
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

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    const params = new URLSearchParams(rangeToQuery(range));
    if (debouncedSku) params.set("sku", debouncedSku);
    if (accountId !== ALL_ACCOUNTS) params.set("accountId", accountId);
    if (sellerId !== ALL_SELLERS) params.set("sellerId", sellerId);
    if (campaignId !== ALL_CAMPAIGNS) params.set("campaignId", campaignId);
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
  }, [range, compare, debouncedSku, accountId, sellerId, campaignId]);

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
          <CardDescription className="text-xs">
            O comparativo desenha métricas de outro período para benchmarking.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-end gap-3">
          <PeriodPicker value={period} onChange={setPeriod} />
          <AccountFilter
            accounts={accounts}
            value={accountId}
            onChange={setAccountId}
          />
          <div className="flex flex-col gap-1.5">
            <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
              Vendedor
            </span>
            <Select
              value={sellerId}
              onValueChange={(v) => setSellerId(v ?? ALL_SELLERS)}
            >
              <SelectTrigger className="w-[180px]">
                <SelectValue>
                  {(v) => {
                    if (!v || v === ALL_SELLERS) return "Todos os vendedores";
                    const s = sellers.find((s) => s.id === v);
                    return s?.name ?? "Selecione";
                  }}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL_SELLERS}>Todos os vendedores</SelectItem>
                {sellers.length === 0 ? (
                  <div className="px-2 py-1.5 text-xs text-muted-foreground">
                    Nenhum vendedor cadastrado.
                  </div>
                ) : (
                  sellers.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.name}
                    </SelectItem>
                  ))
                )}
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
              Campanha
            </span>
            <Select
              value={campaignId}
              onValueChange={(v) => setCampaignId(v ?? ALL_CAMPAIGNS)}
            >
              <SelectTrigger className="w-[220px]">
                <SelectValue>
                  {(v) => {
                    if (!v || v === ALL_CAMPAIGNS) return "Todas as campanhas";
                    const c = campaigns.find((c) => c.id === v);
                    if (!c) return "Selecione";
                    const statusLabel = isCampaignStatus(c.status)
                      ? CAMPAIGN_STATUS_LABELS[c.status]
                      : c.status;
                    return `${c.name} · ${statusLabel}`;
                  }}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL_CAMPAIGNS}>Todas as campanhas</SelectItem>
                {campaigns.map((c) => {
                  const statusLabel = isCampaignStatus(c.status)
                    ? CAMPAIGN_STATUS_LABELS[c.status]
                    : c.status;
                  return (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name} · {statusLabel}
                    </SelectItem>
                  );
                })}
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
              SKU
            </span>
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

      <ItemsPerformance
        range={range}
        accountId={accountId}
        sellerId={sellerId === ALL_SELLERS ? null : sellerId}
        sku={debouncedSku}
        campaignId={campaignId === ALL_CAMPAIGNS ? null : campaignId}
        compare={compare}
      />
    </div>
  );
}
