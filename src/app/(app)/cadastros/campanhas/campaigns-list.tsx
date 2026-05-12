"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  DndContext,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { GripVertical, Plus } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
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
import { cn } from "@/lib/utils";

type CampaignRow = {
  id: string;
  name: string;
  productFamily: string | null;
  status: string;
  startDate: string;
  endDate: string | null;
  statusChangedAt: string;
  itemsCount: number;
  sellers: { id: string; name: string; active: boolean }[];
};

type SellerOption = { id: string; name: string };

function formatDateBr(iso: string) {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y.slice(2)}`;
}

function daysSince(iso: string): number {
  const then = new Date(iso).getTime();
  const now = Date.now();
  return Math.max(0, Math.floor((now - then) / 86_400_000));
}

function daysLabel(n: number): string {
  if (n === 0) return "hoje";
  if (n === 1) return "há 1 dia";
  return `há ${n} dias`;
}

function CampaignCard({ c }: { c: CampaignRow }) {
  const { attributes, listeners, setNodeRef, transform, isDragging } =
    useDraggable({ id: c.id });

  const style: React.CSSProperties = {
    transform: transform
      ? `translate3d(${transform.x}px, ${transform.y}px, 0)`
      : undefined,
    opacity: isDragging ? 0.4 : 1,
  };

  const days = daysSince(c.statusChangedAt);

  return (
    <div ref={setNodeRef} style={style} className="touch-none">
      <Card className="group/campaign-card relative overflow-hidden">
        {/* "Handle" de arrasto cobrindo o card todo */}
        <div
          {...listeners}
          {...attributes}
          aria-label={`Arrastar campanha ${c.name}`}
          className="absolute inset-0 z-10 cursor-grab active:cursor-grabbing"
        />
        <Link
          href={`/cadastros/campanhas/${c.id}`}
          // z-20 fica acima do handle de arrasto pra clique simples virar
          // navegação. Drag tem activation distance, então não conflita.
          className="absolute right-2 top-2 z-20 rounded-md p-1 text-muted-foreground opacity-0 transition-opacity hover:bg-muted hover:text-foreground group-hover/campaign-card:opacity-100"
          onClick={(e) => e.stopPropagation()}
        >
          <GripVertical className="h-3.5 w-3.5 rotate-90" aria-hidden />
        </Link>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">{c.name}</CardTitle>
          {c.productFamily && (
            <div className="text-xs text-muted-foreground">{c.productFamily}</div>
          )}
        </CardHeader>
        <CardContent className="space-y-2 pb-3 text-xs text-muted-foreground">
          <div className="flex items-center justify-between">
            <span>{daysLabel(days)}</span>
            <span className="tabular-nums">{c.itemsCount} itens</span>
          </div>
          <div className="text-[11px]">
            {formatDateBr(c.startDate)}
            {c.endDate ? ` → ${formatDateBr(c.endDate)}` : " → em aberto"}
          </div>
          {c.sellers.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {c.sellers.map((s) => (
                <span
                  key={s.id}
                  className={cn(
                    "rounded-full border px-1.5 py-0.5 text-[10px]",
                    s.active
                      ? "border-border bg-muted text-foreground"
                      : "border-border bg-muted/40 italic",
                  )}
                >
                  {s.name}
                  {!s.active && " (inativo)"}
                </span>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function KanbanColumn({
  status,
  campaigns,
}: {
  status: CampaignStatus;
  campaigns: CampaignRow[];
}) {
  const { setNodeRef, isOver } = useDroppable({ id: status });
  return (
    <div className="flex w-72 shrink-0 flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            className={cn(
              "inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium",
              CAMPAIGN_STATUS_BADGE[status],
            )}
          >
            {CAMPAIGN_STATUS_LABELS[status]}
          </span>
          <span className="text-xs tabular-nums text-muted-foreground">
            {campaigns.length}
          </span>
        </div>
      </div>
      <div
        ref={setNodeRef}
        className={cn(
          "flex min-h-[200px] flex-col gap-2 rounded-lg border border-dashed border-border p-2 transition-colors",
          isOver && "border-accent/60 bg-accent/5",
        )}
      >
        {campaigns.length === 0 ? (
          <div className="grid flex-1 place-items-center text-xs text-muted-foreground">
            Solte uma campanha aqui
          </div>
        ) : (
          campaigns.map((c) => <CampaignCard key={c.id} c={c} />)
        )}
      </div>
    </div>
  );
}

export function CampaignsList({
  initial,
  sellers,
}: {
  initial: CampaignRow[];
  sellers: SellerOption[];
}) {
  const router = useRouter();
  const [campaigns, setCampaigns] = useState(initial);
  const [sellerFilter, setSellerFilter] = useState<Set<string>>(new Set());

  const sensors = useSensors(
    useSensor(PointerSensor, {
      // Distância mínima pra ativar drag — evita conflito com click do Link.
      activationConstraint: { distance: 5 },
    }),
  );

  const filtered = useMemo(() => {
    if (sellerFilter.size === 0) return campaigns;
    return campaigns.filter((c) =>
      c.sellers.some((s) => sellerFilter.has(s.id)),
    );
  }, [campaigns, sellerFilter]);

  const byStatus = useMemo(() => {
    const m = new Map<CampaignStatus, CampaignRow[]>();
    for (const s of CAMPAIGN_STATUSES) m.set(s, []);
    for (const c of filtered) {
      if (isCampaignStatus(c.status)) {
        m.get(c.status)!.push(c);
      }
    }
    return m;
  }, [filtered]);

  async function onDragEnd(event: DragEndEvent) {
    const id = event.active.id as string;
    const newStatus = event.over?.id as string | undefined;
    if (!newStatus || !isCampaignStatus(newStatus)) return;
    const campaign = campaigns.find((c) => c.id === id);
    if (!campaign || campaign.status === newStatus) return;

    const previous = campaign.status;
    // Otimista: atualiza local + statusChangedAt = agora; rollback se falhar.
    setCampaigns((prev) =>
      prev.map((c) =>
        c.id === id
          ? { ...c, status: newStatus, statusChangedAt: new Date().toISOString() }
          : c,
      ),
    );
    try {
      const res = await fetch(`/api/campaigns/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: newStatus }),
      });
      if (!res.ok) {
        const json = (await res.json()) as { error?: string };
        throw new Error(json.error ?? "Falha ao atualizar status");
      }
      toast.success(
        `${campaign.name} → ${CAMPAIGN_STATUS_LABELS[newStatus]}`,
      );
      router.refresh();
    } catch (err) {
      setCampaigns((prev) =>
        prev.map((c) =>
          c.id === id
            ? { ...c, status: previous, statusChangedAt: campaign.statusChangedAt }
            : c,
        ),
      );
      toast.error(err instanceof Error ? err.message : "Erro inesperado");
    }
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="flex items-end gap-3">
              <div className="flex flex-col gap-1.5">
                <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                  Vendedor
                </span>
                <MultiSelectFilter
                  options={sellers}
                  selected={sellerFilter}
                  onChange={setSellerFilter}
                  placeholder="Todos os vendedores"
                  width="w-[220px]"
                  emptyMessage="Cadastre vendedores em /cadastros/vendedores"
                />
              </div>
              <div className="text-xs text-muted-foreground">
                {filtered.length} de {campaigns.length}{" "}
                {campaigns.length === 1 ? "campanha" : "campanhas"}
              </div>
            </div>
            <Button
              variant="accent"
              size="sm"
              render={<Link href="/cadastros/campanhas/nova" />}
            >
              <Plus className="mr-1 h-4 w-4" />
              Nova campanha
            </Button>
          </div>
        </CardHeader>
      </Card>

      {campaigns.length === 0 ? (
        <div className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">
          Nenhuma campanha criada ainda.
        </div>
      ) : (
        <DndContext sensors={sensors} onDragEnd={onDragEnd}>
          <div className="flex gap-3 overflow-x-auto pb-2">
            {CAMPAIGN_STATUSES.map((status) => (
              <KanbanColumn
                key={status}
                status={status}
                campaigns={byStatus.get(status) ?? []}
              />
            ))}
          </div>
        </DndContext>
      )}
    </div>
  );
}
