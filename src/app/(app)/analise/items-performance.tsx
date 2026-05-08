"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { ExternalLink, Loader2 } from "lucide-react";

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatMetric } from "@/lib/format";
import {
  PROVIDER_LABELS,
  type IntegrationProvider,
} from "@/lib/integrations";
import { rangeToQuery, type DateRange } from "@/lib/period";
import { ALL_ACCOUNTS } from "./account-filter";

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
};

type ItemsResponse = {
  items: ItemRow[];
  totals: {
    grossSales: number;
    unitsSold: number;
    ordersCount: number;
    visits: number;
  };
};

function providerLabel(provider: string): string {
  if (provider in PROVIDER_LABELS) {
    return PROVIDER_LABELS[provider as IntegrationProvider];
  }
  return provider;
}

export function ItemsPerformance({
  range,
  accountId,
  sku,
}: {
  range: DateRange;
  accountId: string;
  sku: string;
}) {
  const [data, setData] = useState<ItemsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    // Defere o flip de loading pra evitar cascading-renders do
    // react-hooks/set-state-in-effect; UX é idêntica.
    queueMicrotask(() => {
      if (cancelled) return;
      setLoading(true);
      setError(null);
    });

    const params = new URLSearchParams(rangeToQuery(range));
    if (sku) params.set("sku", sku);
    if (accountId !== ALL_ACCOUNTS) params.set("accountId", accountId);

    fetch(`/api/metrics/items?${params.toString()}`)
      .then(async (res) => {
        if (!res.ok) throw new Error("Erro ao carregar anúncios");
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
  }, [range, accountId, sku]);

  const items = data?.items ?? [];
  const totalGross = data?.totals.grossSales ?? 0;

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-4">
          <div>
            <CardTitle className="text-base">Desempenho dos seus anúncios</CardTitle>
            <CardDescription className="text-xs">
              Anúncios que venderam no período filtrado, ordenados por Vendas Brutas.
            </CardDescription>
          </div>
          {loading && (
            <span className="flex items-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="h-3 w-3 animate-spin" />
              atualizando…
            </span>
          )}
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
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-[60px]"></TableHead>
                <TableHead>Plataforma</TableHead>
                <TableHead>Conta</TableHead>
                <TableHead className="min-w-[280px]">Anúncio</TableHead>
                <TableHead className="text-right">Vendas Brutas</TableHead>
                <TableHead className="text-right">Qtd. Vendas</TableHead>
                <TableHead className="text-right">Preço Médio</TableHead>
                <TableHead className="text-right">% Participação</TableHead>
                <TableHead className="text-right">Unidades</TableHead>
                <TableHead className="text-right">Visitas</TableHead>
                <TableHead className="text-right">Conversão</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((item) => {
                const avgPrice = item.unitsSold > 0 ? item.grossSales / item.unitsSold : 0;
                const conversion = item.visits > 0 ? item.ordersCount / item.visits : 0;
                const share = totalGross > 0 ? item.grossSales / totalGross : 0;
                return (
                  <TableRow key={`${item.accountId}:${item.externalItemId}`}>
                    <TableCell>
                      {item.thumbnail ? (
                        <Image
                          src={item.thumbnail}
                          alt=""
                          width={44}
                          height={44}
                          className="rounded-md border object-cover"
                          unoptimized
                        />
                      ) : (
                        <div className="h-11 w-11 rounded-md border bg-muted" />
                      )}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {providerLabel(item.provider)}
                    </TableCell>
                    <TableCell className="text-xs">{item.accountLabel}</TableCell>
                    <TableCell className="max-w-[420px]">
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
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatMetric(item.grossSales, "currency")}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatMetric(item.ordersCount, "number")}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatMetric(avgPrice, "currency")}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatMetric(share, "percent")}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatMetric(item.unitsSold, "number")}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatMetric(item.visits, "number")}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatMetric(conversion, "percent")}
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
