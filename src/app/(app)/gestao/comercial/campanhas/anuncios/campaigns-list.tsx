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
import { Pencil, Search, Trash2 } from "lucide-react";
import { format } from "date-fns";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { MultiSelectFilter } from "@/components/multi-select-filter";
import { SingleDatePopover } from "@/components/single-date-popover";
import { Input } from "@/components/ui/input";
import {
  CAMPAIGN_STATUSES,
  CAMPAIGN_STATUS_BADGE,
  CAMPAIGN_STATUS_LABELS,
  daysSince,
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

function daysInStatusLabel(n: number, statusLabel: string): string {
  const prefix = n === 0 ? "hoje" : n === 1 ? "há 1 dia" : `há ${n} dias`;
  return `${prefix} em ${statusLabel}`;
}

function CampaignCard({
  c,
  onDeleteClick,
  canEdit,
  canDelete,
}: {
  c: CampaignRow;
  onDeleteClick: (c: CampaignRow) => void;
  canEdit: boolean;
  canDelete: boolean;
}) {
  const { attributes, listeners, setNodeRef, transform, isDragging } =
    useDraggable({ id: c.id });

  const style: React.CSSProperties = {
    transform: transform
      ? `translate3d(${transform.x}px, ${transform.y}px, 0)`
      : undefined,
    opacity: isDragging ? 0.4 : 1,
  };

  const days = daysSince(c.statusChangedAt);
  const statusLabel = isCampaignStatus(c.status)
    ? CAMPAIGN_STATUS_LABELS[c.status]
    : c.status;

  return (
    <div ref={canEdit ? setNodeRef : undefined} style={style} className="touch-none">
      <Card className="group/campaign-card relative overflow-hidden">
        {/* "Handle" de arrasto cobrindo o card todo. Só aparece pra quem pode editar. */}
        {canEdit && (
          <div
            {...listeners}
            {...attributes}
            aria-label={`Arrastar campanha ${c.name}`}
            className="absolute inset-0 z-10 cursor-grab active:cursor-grabbing"
          />
        )}
        {/* z-20 fica acima do handle de arrasto pra cliques virarem ações.
            Drag tem activation distance, então não conflita. */}
        {(canEdit || canDelete) && (
          <div className="absolute right-2 top-2 z-20 flex gap-1 opacity-0 transition-opacity group-hover/campaign-card:opacity-100">
            {canDelete && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onDeleteClick(c);
                }}
                aria-label={`Excluir campanha ${c.name}`}
                className="rounded-md p-1 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden />
              </button>
            )}
            {canEdit && (
              <Link
                href={`/gestao/comercial/campanhas/anuncios/${c.id}`}
                onClick={(e) => e.stopPropagation()}
                aria-label={`Abrir campanha ${c.name}`}
                className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <Pencil className="h-3.5 w-3.5" aria-hidden />
              </Link>
            )}
          </div>
        )}
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">{c.name}</CardTitle>
          {c.productFamily && (
            <div className="text-xs text-muted-foreground">{c.productFamily}</div>
          )}
        </CardHeader>
        <CardContent className="space-y-2 pb-3 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="font-medium text-foreground">
              {daysInStatusLabel(days, statusLabel)}
            </span>
            <span className="tabular-nums text-muted-foreground">
              {c.itemsCount} itens
            </span>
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
  onDeleteClick,
  canEdit,
  canDelete,
}: {
  status: CampaignStatus;
  campaigns: CampaignRow[];
  onDeleteClick: (c: CampaignRow) => void;
  canEdit: boolean;
  canDelete: boolean;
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
          campaigns.map((c) => (
            <CampaignCard
              key={c.id}
              c={c}
              onDeleteClick={onDeleteClick}
              canEdit={canEdit}
              canDelete={canDelete}
            />
          ))
        )}
      </div>
    </div>
  );
}

export function CampaignsList({
  initial,
  sellers,
  canCreate: _canCreate,
  canEdit,
  canDelete,
}: {
  initial: CampaignRow[];
  sellers: SellerOption[];
  canCreate: boolean;
  canEdit: boolean;
  canDelete: boolean;
}) {
  const router = useRouter();
  const [campaigns, setCampaigns] = useState(initial);
  const [sellerFilter, setSellerFilter] = useState<Set<string>>(new Set());
  const [nameFilter, setNameFilter] = useState("");
  const [periodFilter, setPeriodFilter] = useState<Date | null>(null);
  const [pendingMove, setPendingMove] = useState<{
    campaign: CampaignRow;
    from: CampaignStatus;
    to: CampaignStatus;
  } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CampaignRow | null>(null);
  const [deletePending, setDeletePending] = useState(false);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      // Distância mínima pra ativar drag — evita conflito com click do Link.
      activationConstraint: { distance: 5 },
    }),
  );

  // Filtro composto: vendedor + nome (substring case-insensitive em
  // name/productFamily) + data dentro do período da campanha
  // (startDate ≤ data ≤ endDate, endDate null = ainda ativa).
  const filtered = useMemo(() => {
    const term = nameFilter.trim().toLowerCase();
    const periodDay = periodFilter ? format(periodFilter, "yyyy-MM-dd") : null;
    return campaigns.filter((c) => {
      if (sellerFilter.size > 0) {
        if (!c.sellers.some((s) => sellerFilter.has(s.id))) return false;
      }
      if (term) {
        const haystack = `${c.name} ${c.productFamily ?? ""}`.toLowerCase();
        if (!haystack.includes(term)) return false;
      }
      if (periodDay) {
        if (c.startDate.slice(0, 10) > periodDay) return false;
        if (c.endDate && c.endDate.slice(0, 10) < periodDay) return false;
      }
      return true;
    });
  }, [campaigns, sellerFilter, nameFilter, periodFilter]);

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

  function onDragEnd(event: DragEndEvent) {
    if (!canEdit) return;
    const id = event.active.id as string;
    const newStatus = event.over?.id as string | undefined;
    if (!newStatus || !isCampaignStatus(newStatus)) return;
    const campaign = campaigns.find((c) => c.id === id);
    if (!campaign || campaign.status === newStatus) return;
    if (!isCampaignStatus(campaign.status)) return;
    setPendingMove({
      campaign,
      from: campaign.status,
      to: newStatus,
    });
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeletePending(true);
    try {
      const res = await fetch(`/api/campaigns/${target.id}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const json = (await res.json()) as { error?: string };
        throw new Error(json.error ?? "Falha ao excluir");
      }
      setCampaigns((prev) => prev.filter((c) => c.id !== target.id));
      toast.success(`Campanha "${target.name}" excluída`);
      setDeleteTarget(null);
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro inesperado");
    } finally {
      setDeletePending(false);
    }
  }

  async function confirmMove() {
    if (!pendingMove) return;
    const { campaign, to: newStatus } = pendingMove;
    const previous = campaign.status;
    setPendingMove(null);

    // Otimista: atualiza local + statusChangedAt = agora; rollback se falhar.
    setCampaigns((prev) =>
      prev.map((c) =>
        c.id === campaign.id
          ? { ...c, status: newStatus, statusChangedAt: new Date().toISOString() }
          : c,
      ),
    );
    try {
      const res = await fetch(`/api/campaigns/${campaign.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: newStatus }),
      });
      if (!res.ok) {
        const json = (await res.json()) as { error?: string };
        throw new Error(json.error ?? "Falha ao atualizar status");
      }
      toast.success(`${campaign.name} → ${CAMPAIGN_STATUS_LABELS[newStatus]}`);
      router.refresh();
    } catch (err) {
      setCampaigns((prev) =>
        prev.map((c) =>
          c.id === campaign.id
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
            <div className="flex flex-wrap items-end gap-3">
              <div className="flex flex-col gap-1.5">
                <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                  Nome
                </span>
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={nameFilter}
                    onChange={(e) => setNameFilter(e.target.value)}
                    placeholder="Buscar campanha…"
                    className="h-9 w-[220px] pl-8"
                  />
                </div>
              </div>
              <div className="flex flex-col gap-1.5">
                <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                  Período da campanha
                </span>
                <SingleDatePopover
                  value={periodFilter}
                  onChange={setPeriodFilter}
                  placeholder="Selecione uma data"
                  clearable
                  triggerClassName="h-9 w-[200px]"
                />
              </div>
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
                  emptyMessage="Cadastre vendedores em /gestao/comercial/vendedores"
                />
              </div>
              <div className="pb-2 text-xs text-muted-foreground">
                {filtered.length} de {campaigns.length}{" "}
                {campaigns.length === 1 ? "campanha" : "campanhas"}
              </div>
            </div>
            <div className="text-xs text-muted-foreground">
              Crie campanhas a partir de um{" "}
              <Link
                href="/gestao/comercial/projeto/produtos-novos"
                className="font-medium text-accent underline-offset-2 hover:underline"
              >
                projeto em Produtos Novos
              </Link>
              .
            </div>
          </div>
        </CardHeader>
      </Card>

      {campaigns.length === 0 ? (
        <div className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">
          Nenhuma campanha criada ainda. Spawn pelo detalhe de um projeto em{" "}
          <Link
            href="/gestao/comercial/projeto/produtos-novos"
            className="font-medium text-accent underline-offset-2 hover:underline"
          >
            Produtos Novos
          </Link>
          .
        </div>
      ) : (
        <DndContext sensors={sensors} onDragEnd={onDragEnd}>
          <div className="flex gap-3 overflow-x-auto pb-2">
            {CAMPAIGN_STATUSES.map((status) => (
              <KanbanColumn
                key={status}
                status={status}
                campaigns={byStatus.get(status) ?? []}
                onDeleteClick={setDeleteTarget}
                canEdit={canEdit}
                canDelete={canDelete}
              />
            ))}
          </div>
        </DndContext>
      )}

      <Dialog
        open={pendingMove !== null}
        onOpenChange={(open) => {
          if (!open) setPendingMove(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Mover campanha de status?</DialogTitle>
            <DialogDescription>
              {pendingMove && (
                <>
                  Mover <strong>{pendingMove.campaign.name}</strong> de{" "}
                  <strong>{CAMPAIGN_STATUS_LABELS[pendingMove.from]}</strong>{" "}
                  para{" "}
                  <strong>{CAMPAIGN_STATUS_LABELS[pendingMove.to]}</strong>?
                </>
              )}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>
              Cancelar
            </DialogClose>
            <Button onClick={confirmMove}>Confirmar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open && !deletePending) setDeleteTarget(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Excluir campanha?</DialogTitle>
            <DialogDescription>
              {deleteTarget && (
                <>
                  Esta ação apaga a campanha{" "}
                  <strong>{deleteTarget.name}</strong> e todos os items
                  associados. Não dá pra desfazer.
                </>
              )}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>
              Cancelar
            </DialogClose>
            <Button
              variant="destructive"
              onClick={confirmDelete}
              disabled={deletePending}
            >
              Excluir
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
