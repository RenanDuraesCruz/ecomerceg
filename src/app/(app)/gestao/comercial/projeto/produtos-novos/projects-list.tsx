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
import { Pencil, Plus, Search, X } from "lucide-react";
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

function ProjectCard({ p }: { p: ProjectListRow }) {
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

  return (
    <div ref={setNodeRef} style={style} className="touch-none">
      <Card className="group/project-card relative overflow-hidden">
        <div
          {...listeners}
          {...attributes}
          aria-label={`Arrastar projeto ${p.name}`}
          className="absolute inset-0 z-10 cursor-grab active:cursor-grabbing"
        />
        <Link
          href={`/gestao/comercial/projeto/produtos-novos/${p.id}`}
          className="absolute right-2 top-2 z-20 rounded-md p-1 text-muted-foreground opacity-0 transition-opacity hover:bg-muted hover:text-foreground group-hover/project-card:opacity-100"
          onClick={(e) => e.stopPropagation()}
        >
          <Pencil className="h-3.5 w-3.5" aria-hidden />
        </Link>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">{p.name}</CardTitle>
          {p.parentName && (
            <div className="text-[10px] text-muted-foreground">
              Sub de {p.parentName}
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
}: {
  status: ProjectStatus;
  projects: ProjectListRow[];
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
          projects.map((p) => <ProjectCard key={p.id} p={p} />)
        )}
      </div>
    </div>
  );
}

export function ProjectsList({ initial }: { initial: ProjectListRow[] }) {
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
  const [nameFilter, setNameFilter] = useState("");
  const [periodFilter, setPeriodFilter] = useState("");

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
    return projects.filter((p) => {
      if (term) {
        const haystack = `${p.name} ${p.parentName ?? ""}`.toLowerCase();
        if (!haystack.includes(term)) return false;
      }
      if (periodFilter) {
        const createdDay = p.createdAt.slice(0, 10);
        if (createdDay > periodFilter) return false;
        if (p.finalizedAt) {
          const finalizedDay = p.finalizedAt.slice(0, 10);
          if (finalizedDay < periodFilter) return false;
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
                  Período
                </span>
                <div className="flex items-center gap-1">
                  <Input
                    type="date"
                    value={periodFilter}
                    onChange={(e) => setPeriodFilter(e.target.value)}
                    className="h-9 w-[160px]"
                  />
                  {periodFilter && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setPeriodFilter("")}
                      aria-label="Limpar período"
                      className="h-9 w-9 p-0"
                    >
                      <X className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </div>
              </div>
              <div className="pb-2 text-xs text-muted-foreground">
                {filtered.length} de {projects.length}{" "}
                {projects.length === 1 ? "projeto" : "projetos"}
              </div>
            </div>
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
    </div>
  );
}
