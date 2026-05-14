"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameMonth,
  isToday,
  startOfMonth,
  startOfWeek,
  subMonths,
} from "date-fns";
import { ptBR } from "date-fns/locale";
import { ChevronLeft, ChevronRight, Layers, Megaphone } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { cn } from "@/lib/utils";

export type CalendarItem = {
  kind: "campaign" | "project";
  id: string;
  name: string;
  // ISO YYYY-MM-DD da entrada e saída no período. `end = null` = ainda ativo.
  start: string;
  end: string | null;
};

type FilterKind = "all" | "campaign" | "project";

const FILTERS: { value: FilterKind; label: string }[] = [
  { value: "all", label: "Todos" },
  { value: "campaign", label: "Campanhas" },
  { value: "project", label: "Projetos" },
];

const WEEKDAY_LABELS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];

function dayKey(date: Date): string {
  return format(date, "yyyy-MM-dd");
}

function itemHref(item: CalendarItem): string {
  return item.kind === "campaign"
    ? `/gestao/comercial/campanhas/anuncios/${item.id}`
    : `/gestao/comercial/projeto/produtos-novos/${item.id}`;
}

function itemPalette(item: CalendarItem, isPast: boolean): string {
  if (isPast) {
    return "border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100";
  }
  return item.kind === "campaign"
    ? "border-sky-200 bg-sky-50 text-sky-900 hover:bg-sky-100"
    : "border-amber-200 bg-amber-50 text-amber-900 hover:bg-amber-100";
}

export function HomeCalendar({ items }: { items: CalendarItem[] }) {
  const [cursor, setCursor] = useState(() => startOfMonth(new Date()));
  const [filter, setFilter] = useState<FilterKind>("all");

  const filteredItems = useMemo(() => {
    if (filter === "all") return items;
    return items.filter((i) => i.kind === filter);
  }, [items, filter]);

  const gridDays = useMemo(() => {
    const start = startOfWeek(startOfMonth(cursor), { weekStartsOn: 0 });
    const end = endOfWeek(endOfMonth(cursor), { weekStartsOn: 0 });
    return eachDayOfInterval({ start, end });
  }, [cursor]);

  // Pra cada dia visível, busca items que sobrepõem o dia.
  const itemsByDay = useMemo(() => {
    const map = new Map<string, CalendarItem[]>();
    for (const day of gridDays) {
      const k = dayKey(day);
      const list: CalendarItem[] = [];
      for (const it of filteredItems) {
        const startDay = it.start.slice(0, 10);
        const endDay = it.end?.slice(0, 10) ?? null;
        if (startDay > k) continue;
        if (endDay && endDay < k) continue;
        list.push(it);
      }
      map.set(k, list);
    }
    return map;
  }, [filteredItems, gridDays]);

  const todayKey = dayKey(new Date());

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CardTitle className="text-base capitalize">
              {format(cursor, "MMMM yyyy", { locale: ptBR })}
            </CardTitle>
            <div className="flex items-center gap-1">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setCursor((c) => subMonths(c, 1))}
                aria-label="Mês anterior"
                className="h-8 w-8 p-0"
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setCursor(startOfMonth(new Date()))}
                className="h-8 px-2 text-xs"
              >
                Hoje
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setCursor((c) => addMonths(c, 1))}
                aria-label="Próximo mês"
                className="h-8 w-8 p-0"
              >
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
          <div className="flex gap-1">
            {FILTERS.map((f) => (
              <Button
                key={f.value}
                size="sm"
                variant={filter === f.value ? "accent" : "outline"}
                onClick={() => setFilter(f.value)}
                className="h-8"
              >
                {f.label}
              </Button>
            ))}
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-7 gap-px overflow-hidden rounded-md border bg-border text-xs">
          {WEEKDAY_LABELS.map((label) => (
            <div
              key={label}
              className="bg-muted py-1.5 text-center text-[10px] font-medium uppercase tracking-wide text-muted-foreground"
            >
              {label}
            </div>
          ))}
          {gridDays.map((day) => {
            const k = dayKey(day);
            const inMonth = isSameMonth(day, cursor);
            const today = isToday(day);
            const past = k < todayKey;
            const dayItems = itemsByDay.get(k) ?? [];
            const visible = dayItems.slice(0, 2);
            const overflow = dayItems.length - visible.length;
            return (
              <div
                key={k}
                className={cn(
                  "min-h-[88px] bg-card p-1.5 text-[11px]",
                  !inMonth && "opacity-50",
                  today && "ring-2 ring-inset ring-accent",
                )}
              >
                <div
                  className={cn(
                    "mb-1 flex items-center justify-end font-medium",
                    today ? "text-accent" : "text-muted-foreground",
                  )}
                >
                  {format(day, "d")}
                </div>
                <div className="space-y-1">
                  {visible.map((it) => {
                    const Icon = it.kind === "campaign" ? Megaphone : Layers;
                    return (
                      <Link
                        key={`${it.kind}-${it.id}`}
                        href={itemHref(it)}
                        className={cn(
                          "flex items-center gap-1 truncate rounded border px-1.5 py-0.5 text-[10px]",
                          itemPalette(it, past),
                        )}
                        title={`${it.kind === "campaign" ? "Campanha" : "Projeto"}: ${it.name}`}
                      >
                        <Icon className="h-3 w-3 shrink-0" aria-hidden />
                        <span className="truncate">{it.name}</span>
                      </Link>
                    );
                  })}
                  {overflow > 0 && (
                    <div className="text-[10px] text-muted-foreground">
                      +{overflow} mais
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
          <span className="flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-sm border border-sky-200 bg-sky-50" />
            Campanha
          </span>
          <span className="flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-sm border border-amber-200 bg-amber-50" />
            Projeto
          </span>
          <span className="flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-sm border border-slate-200 bg-slate-50" />
            Anterior (já encerrado)
          </span>
        </div>
      </CardContent>
    </Card>
  );
}

