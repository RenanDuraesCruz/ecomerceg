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
import { Pencil, Plus, Search, Trash2 } from "lucide-react";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SingleDatePopover } from "@/components/single-date-popover";
import { daysSince } from "@/lib/campaigns";
import {
  PROJECT_STATUSES,
  PROJECT_STATUS_BADGE,
  PROJECT_STATUS_LABELS,
  isProjectStatus,
  type ProjectStatus,
} from "@/lib/projects";
import { cn } from "@/lib/utils";
import type { ProjectListRow } from "@/types/projects";

function daysInStatusLabel(n: number, statusLabel: string): string {
  const prefix = n === 0 ? "hoje" : n === 1 ? "há 1 dia" : `há ${n} dias`;
  return `${prefix} em ${statusLabel}`;
}

function ProjectCard({
  p,
  onDeleteClick,
  canEdit,
}: {
  p: ProjectListRow;
  onDeleteClick: (p: ProjectListRow) => void;
  canEdit: boolean;
}) {
  const { attributes, listeners, setNodeRef, transform, isDragging } =
    useDraggable({ id: p.id });

  const style: React.CSSProperties = {
    transform: transform
      ? `translate3d(${transform.x}px, ${transform.y}px, 0)`
      : undefined,
    opacity: isDragging ? 0.4 : 1,
  };

  const days = daysSince(p.statusChangedAt);
  const statusLabel = isProjectStatus(p.status)
    ? PROJECT_STATUS_LABELS[p.status]
    : p.status;
  // Pré-bloqueia o botão de excluir quando o card já sabe que há vínculos.
  // Backend faz a checagem definitiva — isto é só UX (tooltip + disable).
  const blocked = p.childrenCount > 0 || Boolean(p.linkedCampaignId);
  const blockedReason = blocked
    ? [
        p.childrenCount > 0
          ? `${p.childrenCount} sub-projeto${p.childrenCount === 1 ? "" : "s"}`
          : null,
        p.linkedCampaignId ? "campanha vinculada" : null,
      ]
        .filter(Boolean)
        .join(" + ")
    : null;

  return (
    <div ref={canEdit ? setNodeRef : undefined} style={style} className="touch-none">
      <Card className="group/project-card relative overflow-hidden">
        {canEdit && (
          <div
            {...listeners}
            {...attributes}
            aria-label={`Arrastar projeto ${p.name}`}
            className="absolute inset-0 z-10 cursor-grab active:cursor-grabbing"
          />
        )}
        {canEdit && (
          <div className="absolute right-2 top-2 z-20 flex gap-1 opacity-0 transition-opacity group-hover/project-card:opacity-100">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                if (blocked) {
                  toast.error(
                    `Não dá pra excluir: projeto tem ${blockedReason}. Remova ou re-vincule antes.`,
                  );
                  return;
                }
                onDeleteClick(p);
              }}
              aria-label={`Excluir projeto ${p.name}`}
              title={
                blocked
                  ? `Bloqueado: ${blockedReason}`
                  : `Excluir ${p.name}`
              }
              className={cn(
                "rounded-md p-1 text-muted-foreground hover:bg-destructive/10 hover:text-destructive",
                blocked && "opacity-50 hover:bg-muted hover:text-muted-foreground",
              )}
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden />
            </button>
            <Link
              href={`/gestao/comercial/projeto/produtos-novos/${p.id}`}
              onClick={(e) => e.stopPropagation()}
              aria-label={`Abrir projeto ${p.name}`}
              className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <Pencil className="h-3.5 w-3.5" aria-hidden />
            </Link>
          </div>
        )}
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">{p.name}</CardTitle>
          {p.parentName && (
            <div className="text-[10px] text-muted-foreground">
              Sub de {p.parentName}
            </div>
          )}
          {(p.linkedCampaignName || p.childrenCount > 0) && (
            <div className="mt-1.5 flex flex-wrap gap-1">
              {p.linkedCampaignName && p.linkedCampaignId && (
                <Link
                  href={`/gestao/comercial/campanhas/anuncios/${p.linkedCampaignId}`}
                  onClick={(e) => e.stopPropagation()}
                  className="relative z-20 inline-flex max-w-full items-center rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-[10px] font-medium text-sky-700 hover:bg-sky-100 dark:border-sky-900/60 dark:bg-sky-950/40 dark:text-sky-300 dark:hover:bg-sky-900/40"
                  title={`Campanha: ${p.linkedCampaignName}`}
                >
                  <span className="truncate">
                    Campanha: {p.linkedCampaignName}
                  </span>
                </Link>
              )}
              {p.childrenCount > 0 && (
                <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-700 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300">
                  {p.childrenCount}{" "}
                  {p.childrenCount === 1 ? "sub-projeto" : "sub-projetos"}
                </span>
              )}
            </div>
          )}
        </CardHeader>
        <CardContent className="space-y-2 pb-3 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="font-medium text-foreground">
              {daysInStatusLabel(days, statusLabel)}
            </span>
            <span className="tabular-nums text-muted-foreground">
              {p.itemsCount} {p.itemsCount === 1 ? "SKU" : "SKUs"}
            </span>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function KanbanColumn({
  status,
  projects,
  onDeleteClick,
  canEdit,
}: {
  status: ProjectStatus;
  projects: ProjectListRow[];
  onDeleteClick: (p: ProjectListRow) => void;
  canEdit: boolean;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: status });
  return (
    <div className="flex w-72 shrink-0 flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            className={cn(
              "inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium",
              PROJECT_STATUS_BADGE[status],
            )}
          >
            {PROJECT_STATUS_LABELS[status]}
          </span>
          <span className="text-xs tabular-nums text-muted-foreground">
            {projects.length}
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
        {projects.length === 0 ? (
          <div className="grid flex-1 place-items-center text-xs text-muted-foreground">
            Solte um projeto aqui
          </div>
        ) : (
          projects.map((p) => (
            <ProjectCard
              key={p.id}
              p={p}
              onDeleteClick={onDeleteClick}
              canEdit={canEdit}
            />
          ))
        )}
      </div>
    </div>
  );
}

export function ProjectsList({
  initial,
  canEdit,
}: {
  initial: ProjectListRow[];
  canEdit: boolean;
}) {
  const router = useRouter();
  const [projects, setProjects] = useState(initial);
  const [createOpen, setCreateOpen] = useState(false);
  const [createName, setCreateName] = useState("");
  const [creating, setCreating] = useState(false);
  const [pendingMove, setPendingMove] = useState<{
    project: ProjectListRow;
    from: ProjectStatus;
    to: ProjectStatus;
  } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ProjectListRow | null>(null);
  const [deletePending, setDeletePending] = useState(false);
  const [nameFilter, setNameFilter] = useState("");
  const [periodFilter, setPeriodFilter] = useState<Date | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 5 },
    }),
  );

  // Filtro composto: nome (substring case-insensitive em name/parent) + data
  // dentro do período de vida do projeto (createdAt ≤ data ≤ finalizadoAt ou
  // hoje se ainda ativo). Compara só por dia (YYYY-MM-DD) pra evitar timezone.
  const filtered = useMemo(() => {
    const term = nameFilter.trim().toLowerCase();
    const periodDay = periodFilter ? format(periodFilter, "yyyy-MM-dd") : null;
    return projects.filter((p) => {
      if (term) {
        const haystack = `${p.name} ${p.parentName ?? ""}`.toLowerCase();
        if (!haystack.includes(term)) return false;
      }
      if (periodDay) {
        const createdDay = p.createdAt.slice(0, 10);
        if (createdDay > periodDay) return false;
        if (p.finalizedAt) {
          const finalizedDay = p.finalizedAt.slice(0, 10);
          if (finalizedDay < periodDay) return false;
        }
      }
      return true;
    });
  }, [projects, nameFilter, periodFilter]);

  const byStatus = useMemo(() => {
    const m = new Map<ProjectStatus, ProjectListRow[]>();
    for (const s of PROJECT_STATUSES) m.set(s, []);
    for (const p of filtered) {
      if (isProjectStatus(p.status)) {
        m.get(p.status)!.push(p);
      }
    }
    return m;
  }, [filtered]);

  function onDragEnd(event: DragEndEvent) {
    const id = event.active.id as string;
    const newStatus = event.over?.id as string | undefined;
    if (!newStatus || !isProjectStatus(newStatus)) return;
    const project = projects.find((p) => p.id === id);
    if (!project || project.status === newStatus) return;
    if (!isProjectStatus(project.status)) return;
    setPendingMove({ project, from: project.status, to: newStatus });
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeletePending(true);
    try {
      const res = await fetch(`/api/produtos-novos/${target.id}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const json = (await res.json()) as { error?: string };
        throw new Error(json.error ?? "Falha ao excluir");
      }
      setProjects((prev) => prev.filter((p) => p.id !== target.id));
      toast.success(`Projeto "${target.name}" excluído`);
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
    const { project, to: newStatus } = pendingMove;
    const previous = project.status;
    setPendingMove(null);

    setProjects((prev) =>
      prev.map((p) =>
        p.id === project.id
          ? { ...p, status: newStatus, statusChangedAt: new Date().toISOString() }
          : p,
      ),
    );
    try {
      const res = await fetch(`/api/produtos-novos/${project.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: newStatus }),
      });
      if (!res.ok) {
        const json = (await res.json()) as { error?: string };
        throw new Error(json.error ?? "Falha ao atualizar status");
      }
      toast.success(`${project.name} → ${PROJECT_STATUS_LABELS[newStatus]}`);
      router.refresh();
    } catch (err) {
      setProjects((prev) =>
        prev.map((p) =>
          p.id === project.id
            ? { ...p, status: previous, statusChangedAt: project.statusChangedAt }
            : p,
        ),
      );
      toast.error(err instanceof Error ? err.message : "Erro inesperado");
    }
  }

  async function onCreate() {
    if (!createName.trim()) return;
    setCreating(true);
    try {
      const res = await fetch("/api/produtos-novos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: createName.trim() }),
      });
      const json = (await res.json()) as { error?: string; project?: { id: string } };
      if (!res.ok) throw new Error(json.error ?? "Falha ao criar projeto");
      toast.success("Projeto criado");
      setCreateOpen(false);
      setCreateName("");
      if (json.project?.id) {
        router.push(`/gestao/comercial/projeto/produtos-novos/${json.project.id}`);
      } else {
        router.refresh();
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro inesperado");
    } finally {
      setCreating(false);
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
                    placeholder="Buscar projeto…"
                    className="h-9 w-[220px] pl-8"
                  />
                </div>
              </div>
              <div className="flex flex-col gap-1.5">
                <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                  Período do projeto
                </span>
                <SingleDatePopover
                  value={periodFilter}
                  onChange={setPeriodFilter}
                  placeholder="Selecione uma data"
                  clearable
                  triggerClassName="h-9 w-[200px]"
                />
              </div>
              <div className="pb-2 text-xs text-muted-foreground">
                {filtered.length} de {projects.length}{" "}
                {projects.length === 1 ? "projeto" : "projetos"}
              </div>
            </div>
            {canEdit && (
              <Button
                variant="accent"
                size="sm"
                onClick={() => {
                  setCreateName("");
                  setCreateOpen(true);
                }}
              >
                <Plus className="mr-1 h-4 w-4" />
                Novo projeto
              </Button>
            )}
          </div>
        </CardHeader>
      </Card>

      {projects.length === 0 ? (
        <div className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">
          Nenhum projeto criado ainda. Clique em &ldquo;Novo projeto&rdquo; pra
          começar.
        </div>
      ) : (
        <DndContext sensors={sensors} onDragEnd={onDragEnd}>
          <div className="flex gap-3 overflow-x-auto pb-2">
            {PROJECT_STATUSES.map((status) => (
              <KanbanColumn
                key={status}
                status={status}
                projects={byStatus.get(status) ?? []}
                onDeleteClick={setDeleteTarget}
                canEdit={canEdit}
              />
            ))}
          </div>
        </DndContext>
      )}

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Novo projeto de Produtos Novos</DialogTitle>
            <DialogDescription>
              Dê um nome — você adiciona os SKUs em seguida.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="project-name">Nome</Label>
            <Input
              id="project-name"
              value={createName}
              onChange={(e) => setCreateName(e.target.value)}
              placeholder="Ex.: Lançamento Q3"
              autoFocus
              onKeyDown={(e) => {
                if (e.key === "Enter") onCreate();
              }}
            />
          </div>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>
              Cancelar
            </DialogClose>
            <Button onClick={onCreate} disabled={creating || !createName.trim()}>
              Criar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={pendingMove !== null}
        onOpenChange={(open) => {
          if (!open) setPendingMove(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Mover projeto de status?</DialogTitle>
            <DialogDescription>
              {pendingMove && (
                <>
                  Mover <strong>{pendingMove.project.name}</strong> de{" "}
                  <strong>{PROJECT_STATUS_LABELS[pendingMove.from]}</strong> para{" "}
                  <strong>{PROJECT_STATUS_LABELS[pendingMove.to]}</strong>?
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
            <DialogTitle>Excluir projeto?</DialogTitle>
            <DialogDescription>
              {deleteTarget && (
                <>
                  Esta ação apaga o projeto{" "}
                  <strong>{deleteTarget.name}</strong> e todos os SKUs nele.
                  Não dá pra desfazer.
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
