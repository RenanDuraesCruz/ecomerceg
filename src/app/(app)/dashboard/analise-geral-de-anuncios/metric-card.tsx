"use client";

import { ArrowDownRight, ArrowUpRight, Info, Minus } from "lucide-react";

import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { formatDelta, formatMetric, type DeltaDirection } from "@/lib/format";
import type { MetricMeta } from "@/lib/metrics";

// Cor do delta. Em métricas normais "up" = bom (verde); em métricas onde
// "menos é melhor" (cancelamentos), a lógica inverte.
function deltaToneClass(direction: DeltaDirection, lowerIsBetter: boolean): string {
  if (direction === "flat") return "text-muted-foreground";
  const isGood = lowerIsBetter ? direction === "down" : direction === "up";
  return isGood ? "text-emerald-600" : "text-rose-600";
}

export function MetricCard({
  meta,
  value,
  previousValue,
  selected,
  onToggle,
  disabled,
}: {
  meta: MetricMeta;
  value: number;
  previousValue?: number | null;
  selected: boolean;
  onToggle: () => void;
  disabled?: boolean;
}) {
  const delta =
    typeof previousValue === "number"
      ? formatDelta(value, previousValue)
      : null;

  return (
    <Card
      role="button"
      tabIndex={0}
      onClick={() => !disabled && onToggle()}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          if (!disabled) onToggle();
        }
      }}
      className={cn(
        "cursor-pointer transition-shadow hover:shadow-md",
        selected && "ring-2",
        disabled && "cursor-not-allowed opacity-50",
      )}
      style={selected ? { boxShadow: `0 0 0 2px ${meta.color}` } : undefined}
    >
      <CardHeader className="pb-2">
        <div className="flex min-h-[2.75rem] items-start justify-between gap-2">
          <CardTitle className="line-clamp-2 min-w-0 text-base font-semibold leading-tight tracking-tight">
            {meta.label}
          </CardTitle>
          <Tooltip>
            <TooltipTrigger
              render={
                <button
                  type="button"
                  aria-label="Mais informações"
                  className="mt-0.5 shrink-0 text-accent/70 transition-colors hover:text-accent"
                  onClick={(e) => e.stopPropagation()}
                  onKeyDown={(e) => e.stopPropagation()}
                />
              }
            >
              <Info className="h-3.5 w-3.5" />
            </TooltipTrigger>
            <TooltipContent>{meta.hint}</TooltipContent>
          </Tooltip>
        </div>
      </CardHeader>
      <CardContent>
        <div className="text-2xl font-semibold tracking-tight">
          {formatMetric(value, meta.format)}
        </div>
        {delta && (
          <div className="mt-1 flex items-center gap-1 text-xs">
            <DeltaIcon
              direction={delta.direction}
              lowerIsBetter={meta.lowerIsBetter ?? false}
            />
            <span className={deltaToneClass(delta.direction, meta.lowerIsBetter ?? false)}>
              {delta.label}
            </span>
            <span className="text-muted-foreground">
              vs {formatMetric(previousValue ?? 0, meta.format)}
            </span>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function DeltaIcon({
  direction,
  lowerIsBetter,
}: {
  direction: DeltaDirection;
  lowerIsBetter: boolean;
}) {
  if (direction === "flat") return <Minus className="h-3 w-3 text-muted-foreground" />;
  const cls = deltaToneClass(direction, lowerIsBetter);
  if (direction === "up") return <ArrowUpRight className={cn("h-3 w-3", cls)} />;
  return <ArrowDownRight className={cn("h-3 w-3", cls)} />;
}
