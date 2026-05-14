"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";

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
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  PROJECT_STATUSES,
  PROJECT_STATUS_BADGE,
  PROJECT_STATUS_LABELS,
  isProjectStatus,
  type ProjectStatus,
} from "@/lib/projects";
import { cn } from "@/lib/utils";
import type {
  AddItemsResponse,
  ProjectWithItems,
  ProjectStatusLogEntry,
} from "@/types/projects";

function durationLabel(ms: number): string {
  const days = Math.floor(ms / 86_400_000);
  if (days >= 1) return days === 1 ? "1 dia" : `${days} dias`;
  const hours = Math.floor(ms / 3_600_000);
  if (hours >= 1) return hours === 1 ? "1 hora" : `${hours} horas`;
  const mins = Math.floor(ms / 60_000);
  return mins <= 1 ? "menos de 1 min" : `${mins} min`;
}

function StatusLogTimeline({ logs }: { logs: ProjectStatusLogEntry[] }) {
  if (logs.length === 0) {
    return (
      <p className="text-xs text-muted-foreground">
        Sem histórico de transições ainda.
      </p>
    );
  }
  const now = Date.now();
  return (
    <ol className="space-y-3">
      {logs.map((log, i) => {
        const enteredMs = new Date(log.enteredAt).getTime();
        const endMs =
          i < logs.length - 1 ? new Date(logs[i + 1].enteredAt).getTime() : now;
        const duration = Math.max(0, endMs - enteredMs);
        const isCurrent = i === logs.length - 1;
        const statusLabel = isProjectStatus(log.status)
          ? PROJECT_STATUS_LABELS[log.status]
          : log.status;
        const badgeClass = isProjectStatus(log.status)
          ? PROJECT_STATUS_BADGE[log.status]
          : "bg-muted text-foreground border-border";
        return (
          <li key={i} className="flex items-start gap-3">
            <div className="flex flex-col items-center pt-1">
              <span
                className={cn(
                  "h-2.5 w-2.5 rounded-full border-2",
                  isCurrent
                    ? "border-accent bg-accent"
                    : "border-muted-foreground bg-background",
                )}
              />
              {i < logs.length - 1 && (
                <span className="mt-1 h-8 w-px bg-border" />
              )}
            </div>
            <div className="flex-1 pb-2">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span
                  className={cn(
                    "inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium",
                    badgeClass,
                  )}
                >
                  {statusLabel}
                </span>
                <span className="font-medium">
                  {isCurrent ? "atual" : durationLabel(duration)}
                </span>
              </div>
              <div className="text-[11px] text-muted-foreground">
                Entrou em{" "}
                {new Date(log.enteredAt).toLocaleString("pt-BR", {
                  day: "2-digit",
                  month: "2-digit",
                  year: "2-digit",
                  hour: "2-digit",
                  minute: "2-digit",
                })}
                {isCurrent && ` · há ${durationLabel(duration)}`}
              </div>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function warningSummary(warnings: AddItemsResponse["warnings"]): string {
  if (warnings.length === 0) return "";
  const head = warnings.slice(0, 3).map((w) => {
    const refs = w.otherProjects
      .map((p) => `${p.kind === "campaign" ? "Campanha" : "Projeto"}: ${p.name}`)
      .join(", ");
    return `${w.sku} (em ${refs})`;
  });
  const rest = warnings.length - head.length;
  return rest > 0 ? `${head.join("; ")} e mais ${rest}` : head.join("; ");
}

export function ProjectDetail({ initial }: { initial: ProjectWithItems }) {
  const router = useRouter();
  const [project, setProject] = useState(initial);
  const [renameOpen, setRenameOpen] = useState(false);
  const [renameValue, setRenameValue] = useState(initial.name);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [addSku, setAddSku] = useState("");
  const [addName, setAddName] = useState("");
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkText, setBulkText] = useState("");
  const [deleteItemTarget, setDeleteItemTarget] = useState<{
    id: string;
    sku: string;
  } | null>(null);
  const [pending, setPending] = useState(false);

  const statusLabel = isProjectStatus(project.status)
    ? PROJECT_STATUS_LABELS[project.status]
    : project.status;
  const statusBadge = isProjectStatus(project.status)
    ? PROJECT_STATUS_BADGE[project.status]
    : "bg-muted text-foreground border-border";

  async function refresh() {
    const res = await fetch(`/api/produtos-novos/${project.id}`);
    if (!res.ok) return;
    const json = (await res.json()) as { project: ProjectWithItems };
    setProject(json.project);
  }

  async function onStatusChange(next: ProjectStatus) {
    if (next === project.status) return;
    const previous = project.status;
    const previousChanged = project.statusChangedAt;
    setProject((p) => ({
      ...p,
      status: next,
      statusChangedAt: new Date().toISOString(),
    }));
    try {
      const res = await fetch(`/api/produtos-novos/${project.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: next }),
      });
      if (!res.ok) {
        const json = (await res.json()) as { error?: string };
        throw new Error(json.error ?? "Falha ao atualizar status");
      }
      toast.success(`Status: ${PROJECT_STATUS_LABELS[next]}`);
      await refresh();
      router.refresh();
    } catch (err) {
      setProject((p) => ({
        ...p,
        status: previous,
        statusChangedAt: previousChanged,
      }));
      toast.error(err instanceof Error ? err.message : "Erro inesperado");
    }
  }

  async function onRename() {
    const name = renameValue.trim();
    if (!name || name === project.name) {
      setRenameOpen(false);
      return;
    }
    setPending(true);
    try {
      const res = await fetch(`/api/produtos-novos/${project.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error ?? "Falha ao renomear");
      toast.success("Projeto renomeado");
      setProject((p) => ({ ...p, name }));
      setRenameOpen(false);
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro inesperado");
    } finally {
      setPending(false);
    }
  }

  async function onDelete() {
    setPending(true);
    try {
      const res = await fetch(`/api/produtos-novos/${project.id}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const json = (await res.json()) as { error?: string };
        throw new Error(json.error ?? "Falha ao deletar");
      }
      toast.success("Projeto deletado");
      router.push("/gestao/comercial/projeto/produtos-novos");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro inesperado");
      setPending(false);
    }
  }

  async function postItems(items: { sku: string; name: string }[]) {
    setPending(true);
    try {
      const res = await fetch(`/api/produtos-novos/${project.id}/items`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items }),
      });
      const json = (await res.json()) as AddItemsResponse & { error?: string };
      if (!res.ok) throw new Error(json.error ?? "Falha ao adicionar");
      if (json.created > 0) {
        toast.success(
          json.created === 1
            ? "SKU adicionado"
            : `${json.created} SKUs adicionados`,
        );
      } else {
        toast.info("Nenhum SKU novo (todos já estão neste projeto).");
      }
      if (json.warnings.length > 0) {
        toast.warning(
          `${json.warnings.length} SKU(s) já em outros projetos: ${warningSummary(json.warnings)}`,
          { duration: 8000 },
        );
      }
      await refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro inesperado");
    } finally {
      setPending(false);
    }
  }

  async function onAddSingle() {
    const sku = addSku.trim();
    if (!sku) return;
    await postItems([{ sku, name: addName.trim() }]);
    setAddSku("");
    setAddName("");
    setAddOpen(false);
  }

  async function onBulk() {
    const items: { sku: string; name: string }[] = [];
    for (const line of bulkText.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      // Aceita "SKU\tNome", "SKU;Nome", "SKU,Nome" ou só "SKU".
      const parts = trimmed.split(/[\t;]| {2,}/, 2);
      const sku = parts[0]?.trim() ?? "";
      const name = (parts[1] ?? "").trim();
      if (sku) items.push({ sku, name });
    }
    if (items.length === 0) {
      toast.error("Cole pelo menos um SKU.");
      return;
    }
    await postItems(items);
    setBulkText("");
    setBulkOpen(false);
  }

  async function onDeleteItem() {
    if (!deleteItemTarget) return;
    setPending(true);
    try {
      const res = await fetch(
        `/api/produtos-novos/${project.id}/items/${deleteItemTarget.id}`,
        { method: "DELETE" },
      );
      if (!res.ok) {
        const json = (await res.json()) as { error?: string };
        throw new Error(json.error ?? "Falha ao remover");
      }
      toast.success("SKU removido");
      setDeleteItemTarget(null);
      await refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro inesperado");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <CardTitle className="text-xl">{project.name}</CardTitle>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setRenameValue(project.name);
                    setRenameOpen(true);
                  }}
                  aria-label="Renomear"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </Button>
              </div>
              <CardDescription className="text-xs">
                Criado em{" "}
                {new Date(project.createdAt).toLocaleDateString("pt-BR", {
                  day: "2-digit",
                  month: "2-digit",
                  year: "numeric",
                })}
              </CardDescription>
            </div>
            <div className="flex items-center gap-2">
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={<Button variant="outline" size="sm" />}
                >
                  <span
                    className={cn(
                      "inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium",
                      statusBadge,
                    )}
                  >
                    {statusLabel}
                  </span>
                </DropdownMenuTrigger>
                <DropdownMenuContent>
                  {PROJECT_STATUSES.map((s) => (
                    <DropdownMenuItem
                      key={s}
                      onClick={() => onStatusChange(s)}
                      disabled={s === project.status}
                    >
                      {PROJECT_STATUS_LABELS[s]}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setDeleteOpen(true)}
                aria-label="Deletar projeto"
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </CardHeader>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="text-base">Itens</CardTitle>
              <CardDescription className="text-xs">
                {project.items.length}{" "}
                {project.items.length === 1 ? "SKU" : "SKUs"} neste projeto
              </CardDescription>
            </div>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setBulkText("");
                  setBulkOpen(true);
                }}
              >
                Colar SKUs
              </Button>
              <Button
                size="sm"
                onClick={() => {
                  setAddSku("");
                  setAddName("");
                  setAddOpen(true);
                }}
              >
                <Plus className="mr-1 h-4 w-4" />
                Adicionar SKU
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {project.items.length === 0 ? (
            <div className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">
              Nenhum SKU adicionado ainda.
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-[180px]">SKU</TableHead>
                  <TableHead>Nome</TableHead>
                  <TableHead>Também em</TableHead>
                  <TableHead className="w-[80px] text-right">Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {project.items.map((item) => (
                  <TableRow key={item.id}>
                    <TableCell className="font-mono text-xs">
                      {item.sku}
                    </TableCell>
                    <TableCell>
                      {item.name || (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell>
                      {item.alsoIn.length === 0 ? (
                        <span className="text-xs text-muted-foreground">—</span>
                      ) : (
                        <div className="flex flex-wrap gap-1">
                          {item.alsoIn.map((p) => {
                            const href =
                              p.kind === "campaign"
                                ? `/gestao/comercial/campanhas/anuncios/${p.id}`
                                : `/gestao/comercial/projeto/produtos-novos/${p.id}`;
                            const prefix =
                              p.kind === "campaign" ? "Campanha" : "Projeto";
                            const palette =
                              p.kind === "campaign"
                                ? "border-sky-200 bg-sky-50 text-sky-900 hover:bg-sky-100"
                                : "border-amber-200 bg-amber-50 text-amber-900 hover:bg-amber-100";
                            return (
                              <Link
                                key={`${p.kind}-${p.id}`}
                                href={href}
                                className={`rounded-full border px-1.5 py-0.5 text-[10px] ${palette}`}
                              >
                                {prefix}: {p.name}
                              </Link>
                            );
                          })}
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() =>
                          setDeleteItemTarget({ id: item.id, sku: item.sku })
                        }
                        aria-label="Remover"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Histórico de status</CardTitle>
          <CardDescription className="text-xs">
            Linha do tempo de transições + tempo em cada etapa.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <StatusLogTimeline logs={project.statusLogs} />
        </CardContent>
      </Card>

      <Dialog open={renameOpen} onOpenChange={setRenameOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Renomear projeto</DialogTitle>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="project-rename">Nome</Label>
            <Input
              id="project-rename"
              value={renameValue}
              onChange={(e) => setRenameValue(e.target.value)}
              autoFocus
              onKeyDown={(e) => {
                if (e.key === "Enter") onRename();
              }}
            />
          </div>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>
              Cancelar
            </DialogClose>
            <Button onClick={onRename} disabled={pending || !renameValue.trim()}>
              Salvar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Deletar projeto?</DialogTitle>
            <DialogDescription>
              <strong>{project.name}</strong> e todos os {project.items.length}{" "}
              SKU(s) serão removidos. Essa ação é permanente.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>
              Cancelar
            </DialogClose>
            <Button variant="destructive" onClick={onDelete} disabled={pending}>
              Deletar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Adicionar SKU</DialogTitle>
            <DialogDescription>
              Nome é manual por enquanto — será puxado do Tiny ERP quando a
              integração estiver pronta.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-2">
              <Label htmlFor="add-sku">SKU</Label>
              <Input
                id="add-sku"
                value={addSku}
                onChange={(e) => setAddSku(e.target.value)}
                placeholder="Ex.: ACAB-C40-001"
                autoFocus
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="add-name">Nome (opcional)</Label>
              <Input
                id="add-name"
                value={addName}
                onChange={(e) => setAddName(e.target.value)}
                placeholder="Ex.: Acabamento C40 preto"
              />
            </div>
          </div>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>
              Cancelar
            </DialogClose>
            <Button onClick={onAddSingle} disabled={pending || !addSku.trim()}>
              Adicionar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={bulkOpen} onOpenChange={setBulkOpen}>
        <DialogContent className="sm:max-w-[560px]">
          <DialogHeader>
            <DialogTitle>Colar SKUs em massa</DialogTitle>
            <DialogDescription>
              Um SKU por linha. Pra incluir o nome, separe com Tab ou ponto-e-vírgula
              (ex.: <code>ACAB-001;Acabamento preto</code>). Nome pode ficar vazio.
            </DialogDescription>
          </DialogHeader>
          <Textarea
            value={bulkText}
            onChange={(e) => setBulkText(e.target.value)}
            placeholder={"ACAB-C40-001\nACAB-C40-002;Acabamento branco\nACAB-C40-003\tAcabamento preto"}
            rows={10}
            className="font-mono text-xs"
          />
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>
              Cancelar
            </DialogClose>
            <Button onClick={onBulk} disabled={pending || !bulkText.trim()}>
              Adicionar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={deleteItemTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteItemTarget(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Remover SKU?</DialogTitle>
            <DialogDescription>
              <strong>{deleteItemTarget?.sku}</strong> será removido deste
              projeto.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>
              Cancelar
            </DialogClose>
            <Button
              variant="destructive"
              onClick={onDeleteItem}
              disabled={pending}
            >
              Remover
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
