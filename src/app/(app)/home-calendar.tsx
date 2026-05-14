"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  getDay,
  isSameMonth,
  isToday,
  setMonth,
  setYear,
  startOfMonth,
  startOfWeek,
} from "date-fns";
import { ptBR } from "date-fns/locale";
import { ArrowRight, CalendarDays, Layers, Megaphone } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { MultiSelectFilter } from "@/components/multi-select-filter";
import { cn } from "@/lib/utils";

export type CalendarItem = {
  kind: "campaign" | "project";
  id: string;
  name: string;
  start: string;
  end: string | null;
};

const KIND_OPTIONS = [
  { id: "campaign", name: "Campanhas" },
  { id: "project", name: "Projetos" },
];

const WEEKDAY_LABELS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];

const MONTH_NAMES = Array.from({ length: 12 }, (_, i) =>
  format(new Date(2025, i, 1), "MMM", { locale: ptBR }),
);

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

export function HomeCalendar({
  items,
  workOnSaturday,
  workOnSunday,
}: {
  items: CalendarItem[];
  workOnSaturday: boolean;
  workOnSunday: boolean;
}) {
  const [cursor, setCursor] = useState(() => startOfMonth(new Date()));
  const [kindFilter, setKindFilter] = useState<Set<string>>(new Set());
  const [pickerOpen, setPickerOpen] = useState(false);
  const [openDayKey, setOpenDayKey] = useState<string | null>(null);

  // Nenhuma seleção = todos os tipos passam (UX igual ao filtro de vendedor).
  const filteredItems = useMemo(() => {
    if (kindFilter.size === 0) return items;
    return items.filter((i) => kindFilter.has(i.kind));
  }, [items, kindFilter]);

  const gridDays = useMemo(() => {
    const start = startOfWeek(startOfMonth(cursor), { weekStartsOn: 0 });
    const end = endOfWeek(endOfMonth(cursor), { weekStartsOn: 0 });
    return eachDayOfInterval({ start, end });
  }, [cursor]);

  // Pra cada dia visível, busca items ativos NESSE dia. Respeita workdays:
  // se sábado está OFF, dias 6 ficam sem activities. Idem domingos (dia 0).
  const itemsByDay = useMemo(() => {
    const map = new Map<string, CalendarItem[]>();
    for (const day of gridDays) {
      const k = dayKey(day);
      const dayOfWeek = getDay(day); // 0 = dom, 6 = sáb
      if (dayOfWeek === 0 && !workOnSunday) {
        map.set(k, []);
        continue;
      }
      if (dayOfWeek === 6 && !workOnSaturday) {
        map.set(k, []);
        continue;
      }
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
  }, [filteredItems, gridDays, workOnSaturday, workOnSunday]);

  const todayKey = dayKey(new Date());
  const openItems = openDayKey ? (itemsByDay.get(openDayKey) ?? []) : [];

  function pickMonth(monthIndex: number) {
    setCursor((c) => startOfMonth(setMonth(c, monthIndex)));
    setPickerOpen(false);
  }
  function pickYear(year: number) {
    setCursor((c) => startOfMonth(setYear(c, year)));
  }

  const currentYear = cursor.getFullYear();
  const currentMonth = cursor.getMonth();
  const todayMonth = new Date().getMonth();
  const todayYear = new Date().getFullYear();
  const isOnToday = currentYear === todayYear && currentMonth === todayMonth;

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle className="text-base">
              Sistema de organização e medição do tempo
            </CardTitle>
            <CardDescription className="text-xs">
              Visualize atividades anteriores, de hoje e previstas.
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Popover open={pickerOpen} onOpenChange={setPickerOpen}>
              <PopoverTrigger
                render={
                  <Button variant="outline" size="sm" className="h-9 capitalize">
                    <CalendarDays className="mr-2 h-4 w-4" />
                    {format(cursor, "MMMM 'de' yyyy", { locale: ptBR })}
                  </Button>
                }
              />
              <PopoverContent align="end" className="w-auto p-3">
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-7 px-2"
                      onClick={() => pickYear(currentYear - 1)}
                      aria-label="Ano anterior"
                    >
                      &minus;
                    </Button>
                    <span className="font-medium tabular-nums">
                      {currentYear}
                    </span>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-7 px-2"
                      onClick={() => pickYear(currentYear + 1)}
                      aria-label="Próximo ano"
                    >
                      +
                    </Button>
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {MONTH_NAMES.map((m, i) => (
                      <Button
                        key={m}
                        size="sm"
                        variant={i === currentMonth ? "accent" : "ghost"}
                        onClick={() => pickMonth(i)}
                        className="h-8 px-2 capitalize"
                      >
                        {m}
                      </Button>
                    ))}
                  </div>
                </div>
              </PopoverContent>
            </Popover>
            <Button
              variant={isOnToday ? "outline" : "accent"}
              size="sm"
              className="h-9"
              onClick={() => setCursor(startOfMonth(new Date()))}
              disabled={isOnToday}
            >
              <ArrowRight className="mr-1.5 h-3.5 w-3.5 rotate-180" />
              Voltar pra hoje
            </Button>
            <div className="flex flex-col gap-1.5">
              <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                Tipo de atividade
              </span>
              <MultiSelectFilter
                options={KIND_OPTIONS}
                selected={kindFilter}
                onChange={setKindFilter}
                placeholder="Todos"
                width="w-[180px]"
              />
            </div>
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
            const dayOfWeek = getDay(day);
            const offDay =
              (dayOfWeek === 0 && !workOnSunday) ||
              (dayOfWeek === 6 && !workOnSaturday);
            return (
              <button
                key={k}
                type="button"
                onClick={() => setOpenDayKey(k)}
                className={cn(
                  "min-h-[96px] cursor-pointer bg-card p-1.5 text-left text-[11px] transition-colors hover:bg-muted/40 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-accent",
                  !inMonth && "opacity-50",
                  today && "ring-2 ring-inset ring-accent",
                  offDay && "bg-muted/30",
                )}
                aria-label={`Atividades em ${format(day, "dd/MM/yyyy")}`}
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
                      <div
                        key={`${it.kind}-${it.id}`}
                        className={cn(
                          "flex items-center gap-1 truncate rounded border px-1.5 py-0.5 text-[10px]",
                          itemPalette(it, past),
                        )}
                      >
                        <Icon className="h-3 w-3 shrink-0" aria-hidden />
                        <span className="truncate">{it.name}</span>
                      </div>
                    );
                  })}
                  {overflow > 0 && (
                    <div className="text-[10px] text-muted-foreground">
                      +{overflow} mais
                    </div>
                  )}
                </div>
              </button>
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
            Anterior (encerrado)
          </span>
          {(!workOnSaturday || !workOnSunday) && (
            <span className="flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-sm border bg-muted/60" />
              Não-útil (definido em Configurações)
            </span>
          )}
        </div>
      </CardContent>

      <Dialog
        open={openDayKey !== null}
        onOpenChange={(open) => {
          if (!open) setOpenDayKey(null);
        }}
      >
        <DialogContent className="sm:max-w-[480px]">
          <DialogHeader>
            <DialogTitle>
              {openDayKey
                ? format(
                    new Date(`${openDayKey}T00:00:00`),
                    "EEEE, dd 'de' MMMM 'de' yyyy",
                    { locale: ptBR },
                  )
                : ""}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-2">
            {openItems.length === 0 ? (
              <p className="rounded-md border border-dashed p-4 text-center text-sm text-muted-foreground">
                Nenhuma atividade neste dia.
              </p>
            ) : (
              openItems.map((it) => {
                const Icon = it.kind === "campaign" ? Megaphone : Layers;
                const past = openDayKey ? openDayKey < todayKey : false;
                return (
                  <Link
                    key={`${it.kind}-${it.id}`}
                    href={itemHref(it)}
                    className={cn(
                      "flex items-center justify-between gap-3 rounded-md border px-3 py-2 text-sm transition-colors",
                      itemPalette(it, past),
                    )}
                  >
                    <span className="flex items-center gap-2">
                      <Icon className="h-4 w-4 shrink-0" aria-hidden />
                      <span className="truncate">{it.name}</span>
                    </span>
                    <span className="shrink-0 text-[10px] uppercase tracking-wide opacity-70">
                      {it.kind === "campaign" ? "Campanha" : "Projeto"}
                    </span>
                  </Link>
                );
              })
            )}
          </div>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>
              Fechar
            </DialogClose>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
