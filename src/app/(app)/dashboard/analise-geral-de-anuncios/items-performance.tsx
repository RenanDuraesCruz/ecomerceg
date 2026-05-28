"use client";

import { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import {
  ArrowDown,
  ArrowDownRight,
  ArrowUp,
  ArrowUpDown,
  ArrowUpRight,
  ExternalLink,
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
import { Checkbox } from "@/components/ui/checkbox";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatDelta, formatMetric, type DeltaDirection } from "@/lib/format";
import {
  PROVIDER_LABELS,
  type IntegrationProvider,
} from "@/lib/integrations";
import { rangeToQuery, type DateRange } from "@/lib/period";
import { cn } from "@/lib/utils";

type ItemRow = {
  externalItemId: string;
  accountId: string;
  accountLabel: string;
  provider: string;
  title: string;
  thumbnail: string | null;
  permalink: string | null;
  status: string | null;
  grossSales: number;
  ordersCount: number;
  unitsSold: number;
  visits: number;
  cancelledSales: number;
  cancelledOrdersCount: number;
  skus: string[];
};

type CompareRow = Omit<ItemRow, "skus">;

type ItemsResponse = {
  items: ItemRow[];
  totals: {
    grossSales: number;
    unitsSold: number;
    ordersCount: number;
    visits: number;
  };
  compareItems: CompareRow[] | null;
  compareTotals: {
    grossSales: number;
    unitsSold: number;
    ordersCount: number;
    visits: number;
  } | null;
};

function providerLabel(provider: string): string {
  if (provider in PROVIDER_LABELS) {
    return PROVIDER_LABELS[provider as IntegrationProvider];
  }
  return provider;
}

type SortKey =
  | "grossSales"
  | "ordersCount"
  | "avgPrice"
  | "share"
  | "unitsSold"
  | "visits"
  | "conversion";
type SortDir = "asc" | "desc";

const SORT_LABELS: Record<SortKey, string> = {
  grossSales: "Vendas Brutas",
  ordersCount: "Qtd. Vendas",
  avgPrice: "Preço Médio",
  share: "% Participação",
  unitsSold: "Unidades",
  visits: "Visitas",
  conversion: "Conversão",
};

function getSortValue(item: ItemRow, key: SortKey, totalGross: number): number {
  switch (key) {
    case "grossSales":
      return item.grossSales;
    case "ordersCount":
      return item.ordersCount;
    case "avgPrice":
      return item.unitsSold > 0 ? item.grossSales / item.unitsSold : 0;
    case "share":
      return totalGross > 0 ? item.grossSales / totalGross : 0;
    case "unitsSold":
      return item.unitsSold;
    case "visits":
      return item.visits;
    case "conversion":
      return item.visits > 0 ? item.ordersCount / item.visits : 0;
  }
}

function SortableHead({
  sortKey,
  sort,
  onToggle,
}: {
  sortKey: SortKey;
  sort: { key: SortKey; dir: SortDir };
  onToggle: (k: SortKey) => void;
}) {
  const active = sort.key === sortKey;
  const Icon = !active ? ArrowUpDown : sort.dir === "desc" ? ArrowDown : ArrowUp;
  return (
    <TableHead className="text-right">
      <button
        type="button"
        onClick={() => onToggle(sortKey)}
        className={cn(
          "inline-flex select-none items-center gap-1 whitespace-nowrap transition-colors hover:text-foreground",
          active ? "text-foreground" : "text-muted-foreground",
        )}
      >
        {SORT_LABELS[sortKey]}
        <Icon className={cn("h-3 w-3 shrink-0", !active && "opacity-60")} />
      </button>
    </TableHead>
  );
}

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

export function ItemsPerformance({
  range,
  accountsCsv,
  sellersCsv,
  campaignsCsv,
  sku,
  compare,
}: {
  range: DateRange;
  accountsCsv: string | null;
  sellersCsv: string | null;
  campaignsCsv: string | null;
  sku: string;
  compare: DateRange | null;
}) {
  const [data, setData] = useState<ItemsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [includeWithoutSales, setIncludeWithoutSales] = useState(false);
  const [sort, setSort] = useState<{ key: SortKey; dir: SortDir }>({
    key: "grossSales",
    dir: "desc",
  });

  function toggleSort(key: SortKey) {
    setSort((prev) =>
      prev.key === key
        ? { key, dir: prev.dir === "desc" ? "asc" : "desc" }
        : { key, dir: "desc" },
    );
  }

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      setLoading(true);
      setError(null);
    });

    const params = new URLSearchParams(rangeToQuery(range));
    if (sku) params.set("sku", sku);
    if (accountsCsv) params.set("accountId", accountsCsv);
    if (sellersCsv) params.set("sellerId", sellersCsv);
    if (campaignsCsv) params.set("campaignId", campaignsCsv);
    if (compare) {
      const cq = rangeToQuery(compare);
      params.set("compareFrom", cq.from);
      params.set("compareTo", cq.to);
    }

    fetch(`/api/metrics/items?${params.toString()}`)
      .then(async (res) => {
        if (!res.ok) {
          const detail = await res
            .json()
            .then((j: { error?: string }) => j.error)
            .catch(() => null);
          throw new Error(
            detail
              ? `Erro ao carregar anúncios: ${detail}`
              : `Erro ao carregar anúncios (HTTP ${res.status})`,
          );
        }
        return (await res.json()) as ItemsResponse;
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
  }, [range, accountsCsv, sellersCsv, sku, campaignsCsv, compare]);

  const allItems = data?.items ?? [];
  const filteredItems = includeWithoutSales
    ? allItems
    : allItems.filter((i) => i.grossSales > 0 || i.ordersCount > 0);
  const totalGross = data?.totals.grossSales ?? 0;
  const hiddenCount = allItems.length - filteredItems.length;

  const items = useMemo(() => {
    const sorted = [...filteredItems];
    sorted.sort((a, b) => {
      const va = getSortValue(a, sort.key, totalGross);
      const vb = getSortValue(b, sort.key, totalGross);
      return sort.dir === "asc" ? va - vb : vb - va;
    });
    return sorted;
  }, [filteredItems, sort, totalGross]);

  const compareMap = useMemo(() => {
    const m = new Map<string, CompareRow>();
    if (!data?.compareItems) return m;
    for (const c of data.compareItems) {
      m.set(`${c.accountId}:${c.externalItemId}`, c);
    }
    return m;
  }, [data]);

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-4">
          <div>
            <CardTitle className="text-base">Desempenho dos seus anúncios</CardTitle>
            <CardDescription className="text-xs">
              {includeWithoutSales
                ? "Inclui anúncios com visitas mas sem vendas."
                : "Anúncios que venderam no período."}{" "}
              Ordenado por {SORT_LABELS[sort.key]} (
              {sort.dir === "desc" ? "maior → menor" : "menor → maior"}).
            </CardDescription>
          </div>
          <div className="flex items-center gap-3">
            <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
              <Checkbox
                checked={includeWithoutSales}
                onCheckedChange={(v) => setIncludeWithoutSales(v === true)}
              />
              Incluir sem vendas
              {!includeWithoutSales && hiddenCount > 0 && (
                <span className="text-muted-foreground/70">({hiddenCount} ocultos)</span>
              )}
            </label>
            {loading && (
              <span className="flex items-center gap-2 text-xs text-muted-foreground">
                <Loader2 className="h-3 w-3 animate-spin" />
                atualizando…
              </span>
            )}
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {error ? (
          <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
            {error}
          </div>
        ) : !loading && items.length === 0 ? (
          <div className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">
            Nenhum anúncio com vendas no período.
          </div>
        ) : (
          <Table className="w-full text-xs [&_td]:py-2 [&_th]:h-9 [&_th]:px-2 [&_td]:px-2">
            <TableHeader>
              <TableRow>
                <TableHead className="w-[56px] min-w-[56px]"></TableHead>
                <TableHead className="w-[100px] min-w-[100px]">Conta</TableHead>
                <TableHead className="min-w-[180px] max-w-[240px]">Anúncio</TableHead>
                <SortableHead sortKey="grossSales" sort={sort} onToggle={toggleSort} />
                <SortableHead sortKey="ordersCount" sort={sort} onToggle={toggleSort} />
                <SortableHead sortKey="avgPrice" sort={sort} onToggle={toggleSort} />
                <SortableHead sortKey="share" sort={sort} onToggle={toggleSort} />
                <SortableHead sortKey="unitsSold" sort={sort} onToggle={toggleSort} />
                <SortableHead sortKey="visits" sort={sort} onToggle={toggleSort} />
                <SortableHead sortKey="conversion" sort={sort} onToggle={toggleSort} />
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((item) => {
                const avgPrice = item.unitsSold > 0 ? item.grossSales / item.unitsSold : 0;
                const conversion = item.visits > 0 ? item.ordersCount / item.visits : 0;
                const share = totalGross > 0 ? item.grossSales / totalGross : 0;

                const prev = compareMap.get(`${item.accountId}:${item.externalItemId}`);
                const prevAvgPrice =
                  prev && prev.unitsSold > 0 ? prev.grossSales / prev.unitsSold : 0;
                const prevConversion =
                  prev && prev.visits > 0 ? prev.ordersCount / prev.visits : 0;

                return (
                  <TableRow key={`${item.accountId}:${item.externalItemId}`}>
                    <TableCell>
                      {item.thumbnail ? (
                        <Image
                          src={item.thumbnail}
                          alt=""
                          width={48}
                          height={48}
                          className="h-12 w-12 rounded-md border object-cover"
                          unoptimized
                        />
                      ) : (
                        <div className="h-12 w-12 rounded-md border bg-muted" />
                      )}
                    </TableCell>
                    <TableCell className="leading-tight">
                      <div className="truncate font-medium">{item.accountLabel}</div>
                      <div className="truncate text-[10px] text-muted-foreground">
                        {providerLabel(item.provider)}
                      </div>
                    </TableCell>
                    <TableCell className="max-w-[240px] whitespace-normal">
                      {item.permalink ? (
                        <a
                          href={item.permalink}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 text-sm hover:underline"
                          title={item.title}
                        >
                          <span className="line-clamp-2">{item.title}</span>
                          <ExternalLink className="h-3 w-3 shrink-0 text-muted-foreground" />
                        </a>
                      ) : (
                        <span className="line-clamp-2 text-sm" title={item.title}>
                          {item.title}
                        </span>
                      )}
                      <div className="mt-0.5 text-[10px] text-muted-foreground">
                        {item.externalItemId}
                      </div>
                      {item.skus.length > 0 && (
                        <div className="mt-0.5 text-[10px] text-muted-foreground">
                          SKU: {item.skus.join(", ")}
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatMetric(item.grossSales, "currency")}
                      {prev && <DeltaBadge current={item.grossSales} previous={prev.grossSales} />}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatMetric(item.ordersCount, "number")}
                      {prev && <DeltaBadge current={item.ordersCount} previous={prev.ordersCount} />}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatMetric(avgPrice, "currency")}
                      {prev && <DeltaBadge current={avgPrice} previous={prevAvgPrice} />}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatMetric(share, "percent")}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatMetric(item.unitsSold, "number")}
                      {prev && <DeltaBadge current={item.unitsSold} previous={prev.unitsSold} />}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatMetric(item.visits, "number")}
                      {prev && <DeltaBadge current={item.visits} previous={prev.visits} />}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatMetric(conversion, "percent")}
                      {prev && <DeltaBadge current={conversion} previous={prevConversion} />}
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
