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
import { formatDelta, formatMetric } from "@/lib/format";
import type { MetricMeta } from "@/lib/metrics";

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
            <DeltaIcon direction={delta.direction} />
            <span
              className={cn(
                delta.direction === "up" && "text-emerald-600",
                delta.direction === "down" && "text-rose-600",
                delta.direction === "flat" && "text-muted-foreground",
              )}
            >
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

function DeltaIcon({ direction }: { direction: "up" | "down" | "flat" }) {
  if (direction === "up") return <ArrowUpRight className="h-3 w-3 text-emerald-600" />;
  if (direction === "down") return <ArrowDownRight className="h-3 w-3 text-rose-600" />;
  return <Minus className="h-3 w-3 text-muted-foreground" />;
}
