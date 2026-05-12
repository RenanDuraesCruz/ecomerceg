"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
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
import { cn } from "@/lib/utils";

type CampaignRow = {
  id: string;
  name: string;
  productFamily: string | null;
  status: string;
  startDate: string;
  endDate: string | null;
  itemsCount: number;
  sellers: { id: string; name: string; active: boolean }[];
};

type SellerOption = { id: string; name: string };

function StatusBadge({ status }: { status: string }) {
  const isKnown = isCampaignStatus(status);
  const cls = isKnown ? CAMPAIGN_STATUS_BADGE[status as CampaignStatus] : "";
  const label = isKnown ? CAMPAIGN_STATUS_LABELS[status as CampaignStatus] : status;
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium",
        cls,
      )}
    >
      {label}
    </span>
  );
}

function formatDateBr(iso: string) {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y.slice(2)}`;
}

export function CampaignsList({
  initial,
  sellers,
}: {
  initial: CampaignRow[];
  sellers: SellerOption[];
}) {
  const router = useRouter();
  const [statusFilter, setStatusFilter] = useState<Set<CampaignStatus>>(new Set());
  const [sellerFilter, setSellerFilter] = useState<Set<string>>(new Set());

  const filtered = useMemo(() => {
    return initial.filter((c) => {
      if (statusFilter.size > 0 && !statusFilter.has(c.status as CampaignStatus)) return false;
      if (sellerFilter.size > 0) {
        const has = c.sellers.some((s) => sellerFilter.has(s.id));
        if (!has) return false;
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

  function toggleSeller(id: string) {
    setSellerFilter((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="text-base">Filtros</CardTitle>
              <CardDescription className="text-xs">
                {filtered.length} de {initial.length} campanha{initial.length === 1 ? "" : "s"}
              </CardDescription>
            </div>
            <Button size="sm" render={<Link href="/cadastros/campanhas/nova" />}>
              <Plus className="mr-1 h-4 w-4" />
              Nova campanha
            </Button>
          </div>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-2">
          {CAMPAIGN_STATUSES.map((s) => {
            const active = statusFilter.has(s);
            return (
              <button
                key={s}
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

          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button variant="outline" size="sm">
                  Vendedores
                  {sellerFilter.size > 0 && (
                    <span className="ml-1 rounded-full bg-primary px-1.5 text-[10px] text-primary-foreground">
                      {sellerFilter.size}
                    </span>
                  )}
                </Button>
              }
            />
            <DropdownMenuContent align="start" className="w-56">
              {sellers.length === 0 ? (
                <div className="px-2 py-1.5 text-xs text-muted-foreground">
                  Nenhum vendedor cadastrado
                </div>
              ) : (
                sellers.map((s) => (
                  <label
                    key={s.id}
                    className="flex items-center gap-2 rounded-sm px-2 py-1.5 text-sm hover:bg-accent"
                  >
                    <Checkbox
                      checked={sellerFilter.has(s.id)}
                      onCheckedChange={() => toggleSeller(s.id)}
                    />
                    {s.name}
                  </label>
                ))
              )}
            </DropdownMenuContent>
          </DropdownMenu>

          {(statusFilter.size > 0 || sellerFilter.size > 0) && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setStatusFilter(new Set());
                setSellerFilter(new Set());
              }}
            >
              Limpar
            </Button>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardContent className="pt-6">
          {filtered.length === 0 ? (
            <div className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">
              {initial.length === 0
                ? "Nenhuma campanha criada ainda."
                : "Nenhuma campanha bate com os filtros."}
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Nome</TableHead>
                  <TableHead>Categoria</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Período</TableHead>
                  <TableHead>Vendedores</TableHead>
                  <TableHead className="text-right">Items</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((c) => (
                  <TableRow
                    key={c.id}
                    className="cursor-pointer hover:bg-accent/40"
                    onClick={() => router.push(`/cadastros/campanhas/${c.id}`)}
                  >
                    <TableCell className="font-medium">{c.name}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {c.productFamily ?? "—"}
                    </TableCell>
                    <TableCell>
                      <StatusBadge status={c.status} />
                    </TableCell>
                    <TableCell className="text-xs">
                      {formatDateBr(c.startDate)} → {c.endDate ? formatDateBr(c.endDate) : "em aberto"}
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1">
                        {c.sellers.length === 0 && (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                        {c.sellers.map((s) => (
                          <span
                            key={s.id}
                            className={cn(
                              "inline-flex items-center rounded-full border px-2 py-0.5 text-[10px]",
                              s.active
                                ? "border-border bg-muted text-foreground"
                                : "border-border bg-muted/40 text-muted-foreground italic",
                            )}
                          >
                            {s.name}
                            {!s.active && " (inativo)"}
                          </span>
                        ))}
                      </div>
                    </TableCell>
                    <TableCell className="text-right tabular-nums text-muted-foreground">
                      {c.itemsCount}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
