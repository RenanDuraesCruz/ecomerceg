"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRightLeft,
  GripVertical,
  Megaphone,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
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
import { SkuSearchInput } from "@/components/sku-search-input";
import {
  CreateTinyProductForm,
  type CreateType,
} from "./create-tiny-product-form";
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
              {log.note && (
                <div className="mt-0.5 text-[11px] italic text-muted-foreground">
                  {log.note}
                </div>
              )}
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

type OtherProject = { id: string; name: string; status: string };
type SellerOption = { id: string; name: string };

type CampaignDraftItem = {
  projectItemId: string;
  sku: string;
  name: string;
  selected: boolean;
  title: string;
  salePrice: string;
  promoPrice: string;
  cost: string;
};

export function ProjectDetail({
  initial,
  otherProjects,
  sellers,
  canEdit,
  canCreateCampaign,
}: {
  initial: ProjectWithItems;
  otherProjects: OtherProject[];
  sellers: SellerOption[];
  canEdit: boolean;
  canCreateCampaign: boolean;
}) {
  const router = useRouter();
  const [project, setProject] = useState(initial);
  const [renameOpen, setRenameOpen] = useState(false);
  const [renameValue, setRenameValue] = useState(initial.name);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  // Quando setado, dialog mostra o form de cadastro do tipo escolhido em vez
  // dos 3 botões. null = mostra os 3 botões (estado inicial do dialog).
  const [createType, setCreateType] = useState<CreateType | null>(null);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkText, setBulkText] = useState("");
  const [deleteItemTarget, setDeleteItemTarget] = useState<{
    id: string;
    sku: string;
  } | null>(null);
  // Quando o DELETE retorna 409 (item em campanha), abre essa modal extra
  // listando as campanhas afetadas + botão de confirmar force-delete.
  const [deleteItemConflict, setDeleteItemConflict] = useState<{
    id: string;
    sku: string;
    campaigns: { id: string; name: string; status: string; ads: number }[];
  } | null>(null);
  const [pending, setPending] = useState(false);
  const [moveTarget, setMoveTarget] = useState<{
    id: string;
    sku: string;
    name: string;
  } | null>(null);
  const [moveDestination, setMoveDestination] = useState<string>("");
  const [spawnOpen, setSpawnOpen] = useState(false);
  const [spawnName, setSpawnName] = useState("");
  const [spawnStartDate, setSpawnStartDate] = useState(() =>
    new Date().toISOString().slice(0, 10),
  );
  const [spawnEndDate, setSpawnEndDate] = useState("");
  const [spawnSellerIds, setSpawnSellerIds] = useState<Set<string>>(new Set());
  const [spawnItems, setSpawnItems] = useState<CampaignDraftItem[]>([]);
  const [pullOpen, setPullOpen] = useState(false);
  const [pullLoading, setPullLoading] = useState(false);
  const [pullParentItems, setPullParentItems] = useState<
    { id: string; sku: string; name: string }[]
  >([]);
  const [pullSelected, setPullSelected] = useState<Set<string>>(new Set());
  // Drag-and-drop pra reordenar items. `dragId` = item sendo arrastado;
  // `dragOverId` = item sob o cursor (pra hover ring). Reorder otimista — UI
  // atualiza antes do POST; falha faz revert.
  const [dragId, setDragId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);

  const sortedOtherProjects = useMemo(
    () =>
      [...otherProjects].sort((a, b) =>
        a.name.localeCompare(b.name, "pt-BR"),
      ),
    [otherProjects],
  );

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

  // 1-clique a partir do resultado do Tiny: já fecha o dialog e dispara o post.
  async function onAddFromTiny(opt: { sku: string; name: string }) {
    const sku = opt.sku.trim();
    if (!sku) {
      toast.error("Produto do Tiny sem SKU. Selecione outro.");
      return;
    }
    setAddOpen(false);
    setCreateType(null);
    await postItems([{ sku, name: opt.name.trim() }]);
  }

  // Callback do <CreateTinyProductForm/> após sucesso: produto foi criado no
  // Tiny + adicionado ao projeto. Fecha o dialog e refresca a lista.
  async function onTinyProductCreated() {
    setAddOpen(false);
    setCreateType(null);
    await refresh();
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

  async function onDeleteItem(force = false) {
    const target = deleteItemTarget ?? deleteItemConflict;
    if (!target) return;
    setPending(true);
    try {
      const res = await fetch(
        `/api/produtos-novos/${project.id}/items/${target.id}${force ? "?force=1" : ""}`,
        { method: "DELETE" },
      );
      if (res.status === 409) {
        // Item está em campanha — abre dialog de confirmação com lista.
        const json = (await res.json()) as {
          error?: string;
          blockedBy?: {
            campaigns: {
              id: string;
              name: string;
              status: string;
              ads: number;
            }[];
          };
        };
        setDeleteItemTarget(null);
        setDeleteItemConflict({
          id: target.id,
          sku: target.sku,
          campaigns: json.blockedBy?.campaigns ?? [],
        });
        return;
      }
      if (!res.ok) {
        const json = (await res.json()) as { error?: string };
        throw new Error(json.error ?? "Falha ao remover");
      }
      toast.success("SKU removido");
      setDeleteItemTarget(null);
      setDeleteItemConflict(null);
      await refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro inesperado");
    } finally {
      setPending(false);
    }
  }

  async function onMoveItem() {
    if (!moveTarget || !moveDestination) return;
    setPending(true);
    try {
      const res = await fetch(
        `/api/produtos-novos/${project.id}/items/${moveTarget.id}/move`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ destinationProjectId: moveDestination }),
        },
      );
      const json = (await res.json()) as {
        error?: string;
        addedToCampaign?: boolean;
        campaign?: { id: string; name: string } | null;
      };
      if (!res.ok) throw new Error(json.error ?? "Falha ao mover");
      toast.success("SKU movido");
      if (json.addedToCampaign && json.campaign) {
        toast.info(`Também adicionado à campanha: ${json.campaign.name}`);
      }
      setMoveTarget(null);
      setMoveDestination("");
      await refresh();
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro inesperado");
    } finally {
      setPending(false);
    }
  }

  function openSpawn() {
    setSpawnName("");
    setSpawnStartDate(new Date().toISOString().slice(0, 10));
    setSpawnEndDate("");
    setSpawnSellerIds(new Set());
    setSpawnItems(
      project.items.map((i) => ({
        projectItemId: i.id,
        sku: i.sku,
        name: i.name,
        selected: false,
        title: i.name || i.sku,
        salePrice: "",
        promoPrice: "",
        cost: "",
      })),
    );
    setSpawnOpen(true);
  }

  function toggleSpawnItem(projectItemId: string) {
    setSpawnItems((items) =>
      items.map((it) =>
        it.projectItemId === projectItemId
          ? { ...it, selected: !it.selected }
          : it,
      ),
    );
  }

  function updateSpawnItem(
    projectItemId: string,
    field: keyof CampaignDraftItem,
    value: string,
  ) {
    setSpawnItems((items) =>
      items.map((it) =>
        it.projectItemId === projectItemId ? { ...it, [field]: value } : it,
      ),
    );
  }

  function toggleSpawnSeller(sellerId: string) {
    setSpawnSellerIds((prev) => {
      const next = new Set(prev);
      if (next.has(sellerId)) next.delete(sellerId);
      else next.add(sellerId);
      return next;
    });
  }

  async function onSpawnSubmit() {
    const name = spawnName.trim();
    if (!name) {
      toast.error("Informe o nome da campanha.");
      return;
    }
    const selected = spawnItems.filter((i) => i.selected);
    if (selected.length === 0) {
      toast.error("Selecione ao menos 1 SKU.");
      return;
    }
    const itemsPayload: {
      projectItemId: string;
      title: string;
      salePrice: number;
      promoPrice?: number | null;
      cost?: number | null;
    }[] = [];
    for (const it of selected) {
      const price = Number(it.salePrice);
      if (!Number.isFinite(price) || price < 0) {
        toast.error(`Preço de venda inválido em ${it.sku}.`);
        return;
      }
      const promo = it.promoPrice === "" ? null : Number(it.promoPrice);
      const cost = it.cost === "" ? null : Number(it.cost);
      if (promo !== null && (!Number.isFinite(promo) || promo < 0)) {
        toast.error(`Preço promo inválido em ${it.sku}.`);
        return;
      }
      if (cost !== null && (!Number.isFinite(cost) || cost < 0)) {
        toast.error(`Custo inválido em ${it.sku}.`);
        return;
      }
      itemsPayload.push({
        projectItemId: it.projectItemId,
        title: it.title.trim() || it.sku,
        salePrice: price,
        promoPrice: promo,
        cost,
      });
    }

    setPending(true);
    try {
      const res = await fetch(
        `/api/produtos-novos/${project.id}/spawn-campaign`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            itemIds: selected.map((i) => i.projectItemId),
            campaign: {
              name,
              startDate: spawnStartDate,
              endDate: spawnEndDate || null,
              sellerIds: [...spawnSellerIds],
              items: itemsPayload,
            },
          }),
        },
      );
      const json = (await res.json()) as {
        error?: string;
        campaign?: { id: string };
        project?: { id: string };
      };
      if (!res.ok) throw new Error(json.error ?? "Falha ao criar campanha");
      toast.success("Campanha criada");
      setSpawnOpen(false);
      if (json.campaign) {
        router.push(`/gestao/comercial/campanhas/anuncios/${json.campaign.id}`);
      } else {
        await refresh();
        router.refresh();
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro inesperado");
    } finally {
      setPending(false);
    }
  }

  async function openPullDialog() {
    if (!project.parentProjectId) return;
    setPullLoading(true);
    setPullOpen(true);
    setPullSelected(new Set());
    try {
      const res = await fetch(
        `/api/produtos-novos/${project.parentProjectId}`,
      );
      if (!res.ok) throw new Error("Falha ao carregar pai.");
      const json = (await res.json()) as {
        project: { items: { id: string; sku: string; name: string }[] };
      };
      setPullParentItems(
        json.project.items.map((i) => ({
          id: i.id,
          sku: i.sku,
          name: i.name,
        })),
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro inesperado");
      setPullOpen(false);
    } finally {
      setPullLoading(false);
    }
  }

  function togglePullItem(itemId: string) {
    setPullSelected((prev) => {
      const next = new Set(prev);
      if (next.has(itemId)) next.delete(itemId);
      else next.add(itemId);
      return next;
    });
  }

  async function onPullSubmit() {
    if (pullSelected.size === 0) {
      toast.error("Selecione ao menos 1 SKU.");
      return;
    }
    setPending(true);
    try {
      const res = await fetch(
        `/api/produtos-novos/${project.id}/pull-from-parent`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ itemIds: [...pullSelected] }),
        },
      );
      const json = (await res.json()) as {
        error?: string;
        moved?: number;
        addedToCampaign?: number;
        campaignId?: string | null;
        promoted?: { id: string; name: string } | null;
        renamed?: number;
      };
      if (!res.ok) throw new Error(json.error ?? "Falha ao adicionar.");
      const moved = json.moved ?? 0;
      toast.success(
        moved === 1 ? "SKU adicionado" : `${moved} SKUs adicionados`,
      );
      if (json.addedToCampaign && json.addedToCampaign > 0) {
        toast.info(
          json.addedToCampaign === 1
            ? "Também incluído na campanha linkada."
            : `${json.addedToCampaign} também incluídos na campanha linkada.`,
        );
      }
      if (json.promoted) {
        const renamedNote =
          json.renamed && json.renamed > 0
            ? ` · ${json.renamed} sub${json.renamed === 1 ? "" : "s"} renumerado${json.renamed === 1 ? "" : "s"}`
            : "";
        toast.info(
          `Pai esvaziado. "${json.promoted.name}" virou o novo pai${renamedNote}.`,
        );
        // Promovido pode ser o próprio projeto atual; navegar pra ele garante
        // que o usuário vê o nome novo + status sem precisar voltar à lista.
        router.push(
          `/gestao/comercial/projeto/produtos-novos/${json.promoted.id}`,
        );
      }
      setPullOpen(false);
      setPullSelected(new Set());
      setPullParentItems([]);
      await refresh();
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro inesperado");
    } finally {
      setPending(false);
    }
  }

  const canPullFromParent =
    project.parentProjectId !== null && project.status !== "finalizada";

  async function persistOrder(orderedIds: string[]) {
    try {
      const res = await fetch(
        `/api/produtos-novos/${project.id}/items/reorder`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ orderedIds }),
        },
      );
      if (!res.ok) {
        const json = (await res.json()) as { error?: string };
        throw new Error(json.error ?? "Falha ao reordenar");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro inesperado");
      // Revert: refetch do servidor restaura a ordem antiga.
      await refresh();
    }
  }

  function onRowDrop(targetId: string) {
    const sourceId = dragId;
    setDragId(null);
    setDragOverId(null);
    if (!sourceId || sourceId === targetId) return;
    const items = project.items;
    const srcIdx = items.findIndex((i) => i.id === sourceId);
    const tgtIdx = items.findIndex((i) => i.id === targetId);
    if (srcIdx === -1 || tgtIdx === -1) return;
    const next = [...items];
    const [moved] = next.splice(srcIdx, 1);
    next.splice(tgtIdx, 0, moved);
    setProject((p) => ({ ...p, items: next }));
    void persistOrder(next.map((i) => i.id));
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <CardTitle className="text-xl">{project.name}</CardTitle>
                {canEdit && (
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
                )}
              </div>
              <CardDescription className="text-xs">
                Criado em{" "}
                {new Date(project.createdAt).toLocaleDateString("pt-BR", {
                  day: "2-digit",
                  month: "2-digit",
                  year: "numeric",
                })}
              </CardDescription>
              {(project.parentName || project.linkedCampaign) && (
                <div className="flex flex-wrap gap-2 text-xs">
                  {project.parentName && project.parentProjectId && (
                    <Link
                      href={`/gestao/comercial/projeto/produtos-novos/${project.parentProjectId}`}
                      className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-amber-900 hover:bg-amber-100"
                    >
                      Sub-projeto de: {project.parentName}
                    </Link>
                  )}
                  {project.linkedCampaign && (
                    <Link
                      href={`/gestao/comercial/campanhas/anuncios/${project.linkedCampaign.id}`}
                      className="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-sky-900 hover:bg-sky-100"
                    >
                      Campanha: {project.linkedCampaign.name}
                    </Link>
                  )}
                </div>
              )}
            </div>
            <div className="flex items-center gap-2">
              {canEdit ? (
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
              ) : (
                <span
                  className={cn(
                    "inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium",
                    statusBadge,
                  )}
                >
                  {statusLabel}
                </span>
              )}
              {canEdit && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setDeleteOpen(true)}
                  aria-label="Deletar projeto"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              )}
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
            <div className="flex flex-wrap gap-2">
              {canEdit && canPullFromParent && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={openPullDialog}
                  title="Trazer SKUs do projeto pai pra cá (e pra campanha linkada)"
                >
                  <ArrowRightLeft className="mr-1 h-4 w-4 rotate-180" />
                  Trazer do pai
                </Button>
              )}
              {canCreateCampaign && (
                <Button
                  variant="accent"
                  size="sm"
                  onClick={openSpawn}
                  disabled={project.items.length === 0}
                >
                  <Megaphone className="mr-1 h-4 w-4" />
                  Criar campanha
                </Button>
              )}
              {canEdit && (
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
              )}
              {canEdit && (
                <Button
                  size="sm"
                  onClick={() => {
                    setCreateType(null);
                    setAddOpen(true);
                  }}
                >
                  <Plus className="mr-1 h-4 w-4" />
                  Adicionar SKU
                </Button>
              )}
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
                  {canEdit && <TableHead className="w-[32px]"></TableHead>}
                  <TableHead className="w-[180px]">SKU</TableHead>
                  <TableHead>Nome</TableHead>
                  <TableHead>Também em</TableHead>
                  {canEdit && (
                    <TableHead className="w-[120px] text-right">Ações</TableHead>
                  )}
                </TableRow>
              </TableHeader>
              <TableBody>
                {project.items.map((item) => (
                  <TableRow
                    key={item.id}
                    draggable={canEdit}
                    onDragStart={
                      canEdit
                        ? (e) => {
                            setDragId(item.id);
                            e.dataTransfer.effectAllowed = "move";
                            // Firefox exige setData() pra disparar o drag.
                            e.dataTransfer.setData("text/plain", item.id);
                          }
                        : undefined
                    }
                    onDragOver={
                      canEdit
                        ? (e) => {
                            if (!dragId || dragId === item.id) return;
                            e.preventDefault();
                            e.dataTransfer.dropEffect = "move";
                            if (dragOverId !== item.id) setDragOverId(item.id);
                          }
                        : undefined
                    }
                    onDragLeave={
                      canEdit
                        ? () => {
                            if (dragOverId === item.id) setDragOverId(null);
                          }
                        : undefined
                    }
                    onDrop={
                      canEdit
                        ? (e) => {
                            e.preventDefault();
                            onRowDrop(item.id);
                          }
                        : undefined
                    }
                    onDragEnd={
                      canEdit
                        ? () => {
                            setDragId(null);
                            setDragOverId(null);
                          }
                        : undefined
                    }
                    className={cn(
                      dragId === item.id && "opacity-40",
                      dragOverId === item.id &&
                        "outline outline-2 outline-accent",
                    )}
                  >
                    {canEdit && (
                      <TableCell className="cursor-grab text-muted-foreground active:cursor-grabbing">
                        <GripVertical className="h-4 w-4" aria-label="Arrastar" />
                      </TableCell>
                    )}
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
                    {canEdit && (
                      <TableCell className="text-right">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setMoveTarget({
                              id: item.id,
                              sku: item.sku,
                              name: item.name,
                            });
                            setMoveDestination("");
                          }}
                          disabled={sortedOtherProjects.length === 0}
                          aria-label="Mover pra outro projeto"
                          title="Mover pra outro projeto"
                        >
                          <ArrowRightLeft className="h-4 w-4" />
                        </Button>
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
                    )}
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

      <Dialog
        open={addOpen}
        onOpenChange={(open) => {
          setAddOpen(open);
          if (!open) setCreateType(null);
        }}
      >
        <DialogContent className="sm:max-w-[640px]">
          <DialogHeader>
            <DialogTitle>Adicionar SKU</DialogTitle>
            <DialogDescription>
              Busque um produto existente no ERP — ou cadastre um novo abaixo.
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-[70vh] space-y-4 overflow-y-auto pr-1">
            <div className="space-y-2">
              <Label>Buscar no Tiny</Label>
              <SkuSearchInput
                onSelect={onAddFromTiny}
                placeholder="Digite o SKU ou Nome..."
                autoFocus={createType === null}
              />
            </div>
            <div className="relative">
              <div className="absolute inset-0 flex items-center">
                <span className="w-full border-t" />
              </div>
              <div className="relative flex justify-center text-[10px] uppercase tracking-wide">
                <span className="bg-background px-2 text-muted-foreground">
                  Ou cadastre um produto novo no ERP
                </span>
              </div>
            </div>
            {createType === null ? (
              <div className="grid grid-cols-3 gap-2">
                <Button
                  variant="outline"
                  type="button"
                  onClick={() => setCreateType("simples")}
                  className="h-auto flex-col items-start gap-0.5 py-3"
                >
                  <span className="font-medium">Simples</span>
                  <span className="text-[10px] text-muted-foreground">
                    Produto comum
                  </span>
                </Button>
                <Button
                  variant="outline"
                  type="button"
                  onClick={() => setCreateType("fabricado")}
                  className="h-auto flex-col items-start gap-0.5 py-3"
                >
                  <span className="font-medium">Fabricado</span>
                  <span className="text-[10px] text-muted-foreground">
                    Tem matérias-primas
                  </span>
                </Button>
                <Button
                  variant="outline"
                  type="button"
                  onClick={() => setCreateType("kit")}
                  className="h-auto flex-col items-start gap-0.5 py-3"
                >
                  <span className="font-medium">Kit</span>
                  <span className="text-[10px] text-muted-foreground">
                    Combo de SKUs
                  </span>
                </Button>
              </div>
            ) : (
              <CreateTinyProductForm
                projectId={project.id}
                type={createType}
                onSuccess={onTinyProductCreated}
                onCancel={() => setCreateType(null)}
              />
            )}
          </div>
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
              onClick={() => onDeleteItem(false)}
              disabled={pending}
            >
              Remover
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={deleteItemConflict !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteItemConflict(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Atenção — SKU está em campanha</DialogTitle>
            <DialogDescription>
              <strong>{deleteItemConflict?.sku}</strong> faz parte de{" "}
              {deleteItemConflict?.campaigns.length} campanha(s). Remover daqui
              também remove o anúncio e qualquer dado salvo (título,
              descrição) de cada conta.
            </DialogDescription>
          </DialogHeader>
          {deleteItemConflict && deleteItemConflict.campaigns.length > 0 && (
            <ul className="space-y-1 rounded-md border bg-muted/30 p-3 text-xs">
              {deleteItemConflict.campaigns.map((c) => (
                <li key={c.id} className="flex items-center justify-between">
                  <Link
                    href={`/gestao/comercial/campanhas/anuncios/${c.id}`}
                    className="font-medium text-accent underline-offset-2 hover:underline"
                    target="_blank"
                  >
                    {c.name}
                  </Link>
                  <span className="text-muted-foreground">
                    {c.status}
                    {c.ads > 0 ? ` · ${c.ads} dado(s) de anúncio` : ""}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>
              Cancelar
            </DialogClose>
            <Button
              variant="destructive"
              onClick={() => onDeleteItem(true)}
              disabled={pending}
            >
              Remover mesmo assim
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={moveTarget !== null}
        onOpenChange={(open) => {
          if (!open) {
            setMoveTarget(null);
            setMoveDestination("");
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Mover SKU pra outro projeto</DialogTitle>
            <DialogDescription>
              <strong>{moveTarget?.sku}</strong>
              {moveTarget?.name ? ` — ${moveTarget.name}` : ""}. Se o destino
              tiver campanha linkada ativa, o SKU também é adicionado lá.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="move-dest">Projeto de destino</Label>
            <select
              id="move-dest"
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              value={moveDestination}
              onChange={(e) => setMoveDestination(e.target.value)}
            >
              <option value="">Selecione…</option>
              {sortedOtherProjects.map((p) => {
                const statusLabel = isProjectStatus(p.status)
                  ? PROJECT_STATUS_LABELS[p.status]
                  : p.status;
                return (
                  <option key={p.id} value={p.id}>
                    {p.name} ({statusLabel})
                  </option>
                );
              })}
            </select>
          </div>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>
              Cancelar
            </DialogClose>
            <Button
              onClick={onMoveItem}
              disabled={pending || !moveDestination}
            >
              Mover
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={spawnOpen} onOpenChange={setSpawnOpen}>
        <DialogContent className="sm:max-w-[760px]">
          <DialogHeader>
            <DialogTitle>Criar campanha</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 max-h-[60vh] overflow-y-auto pr-1">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="spawn-name">Nome da campanha</Label>
                <Input
                  id="spawn-name"
                  value={spawnName}
                  onChange={(e) => setSpawnName(e.target.value)}
                  placeholder="Ex.: Acabamento Semana 1"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-2">
                  <Label htmlFor="spawn-start">Início</Label>
                  <Input
                    id="spawn-start"
                    type="date"
                    value={spawnStartDate}
                    onChange={(e) => setSpawnStartDate(e.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="spawn-end">Fim</Label>
                  <Input
                    id="spawn-end"
                    type="date"
                    value={spawnEndDate}
                    onChange={(e) => setSpawnEndDate(e.target.value)}
                  />
                </div>
              </div>
            </div>

            {sellers.length > 0 && (
              <div className="space-y-2">
                <Label>Vendedores</Label>
                <div className="flex flex-wrap gap-1.5">
                  {sellers.map((s) => {
                    const checked = spawnSellerIds.has(s.id);
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => toggleSpawnSeller(s.id)}
                        className={cn(
                          "rounded-full border px-2 py-0.5 text-xs",
                          checked
                            ? "border-accent bg-accent/10 text-foreground"
                            : "border-border bg-muted text-muted-foreground hover:bg-muted/70",
                        )}
                      >
                        {s.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="space-y-2">
              <Label>SKUs ({spawnItems.filter((i) => i.selected).length} selecionados de {spawnItems.length})</Label>
              <div className="rounded-md border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-[40px]"></TableHead>
                      <TableHead className="w-[140px]">SKU</TableHead>
                      <TableHead>Título</TableHead>
                      <TableHead className="w-[100px] text-right">Venda</TableHead>
                      <TableHead className="w-[100px] text-right">Promo</TableHead>
                      <TableHead className="w-[100px] text-right">Custo</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {spawnItems.map((it) => (
                      <TableRow key={it.projectItemId}>
                        <TableCell>
                          <input
                            type="checkbox"
                            checked={it.selected}
                            onChange={() => toggleSpawnItem(it.projectItemId)}
                            className="h-4 w-4 cursor-pointer"
                          />
                        </TableCell>
                        <TableCell className="font-mono text-xs">
                          {it.sku}
                        </TableCell>
                        <TableCell>
                          <Input
                            value={it.title}
                            onChange={(e) =>
                              updateSpawnItem(
                                it.projectItemId,
                                "title",
                                e.target.value,
                              )
                            }
                            disabled={!it.selected}
                            className="h-8"
                          />
                        </TableCell>
                        <TableCell>
                          <Input
                            type="number"
                            min="0"
                            step="0.01"
                            inputMode="decimal"
                            value={it.salePrice}
                            onChange={(e) =>
                              updateSpawnItem(
                                it.projectItemId,
                                "salePrice",
                                e.target.value,
                              )
                            }
                            disabled={!it.selected}
                            placeholder="0,00"
                            className="h-8 text-right"
                          />
                        </TableCell>
                        <TableCell>
                          <Input
                            type="number"
                            min="0"
                            step="0.01"
                            inputMode="decimal"
                            value={it.promoPrice}
                            onChange={(e) =>
                              updateSpawnItem(
                                it.projectItemId,
                                "promoPrice",
                                e.target.value,
                              )
                            }
                            disabled={!it.selected}
                            placeholder="—"
                            className="h-8 text-right"
                          />
                        </TableCell>
                        <TableCell>
                          <Input
                            type="number"
                            min="0"
                            step="0.01"
                            inputMode="decimal"
                            value={it.cost}
                            onChange={(e) =>
                              updateSpawnItem(
                                it.projectItemId,
                                "cost",
                                e.target.value,
                              )
                            }
                            disabled={!it.selected}
                            placeholder="—"
                            className="h-8 text-right"
                          />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </div>
          </div>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>
              Cancelar
            </DialogClose>
            <Button onClick={onSpawnSubmit} disabled={pending}>
              Criar campanha
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={pullOpen}
        onOpenChange={(open) => {
          if (!open) {
            setPullOpen(false);
            setPullSelected(new Set());
            setPullParentItems([]);
          }
        }}
      >
        <DialogContent className="sm:max-w-[520px]">
          <DialogHeader>
            <DialogTitle>Trazer SKUs do projeto pai</DialogTitle>
            <DialogDescription>
              Os SKUs marcados são movidos pra cá. Se este sub-projeto tem
              campanha linkada ativa, os SKUs também entram lá.
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-[50vh] space-y-1 overflow-y-auto">
            {pullLoading ? (
              <div className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">
                Carregando…
              </div>
            ) : pullParentItems.length === 0 ? (
              <div className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">
                O pai não tem mais SKUs disponíveis.
              </div>
            ) : (
              pullParentItems.map((it) => {
                const checked = pullSelected.has(it.id);
                return (
                  <label
                    key={it.id}
                    className="flex cursor-pointer items-center gap-3 rounded-md border border-border px-3 py-2 hover:bg-muted/40"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => togglePullItem(it.id)}
                      className="h-4 w-4 cursor-pointer"
                    />
                    <div className="flex flex-1 flex-col">
                      <span className="font-mono text-xs">{it.sku}</span>
                      {it.name && (
                        <span className="text-xs text-muted-foreground">
                          {it.name}
                        </span>
                      )}
                    </div>
                  </label>
                );
              })
            )}
          </div>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>
              Cancelar
            </DialogClose>
            <Button
              onClick={onPullSubmit}
              disabled={pending || pullSelected.size === 0}
            >
              Adicionar ({pullSelected.size})
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
