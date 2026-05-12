"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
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
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { SingleDatePopover } from "@/components/single-date-popover";
import {
  CAMPAIGN_STATUSES,
  CAMPAIGN_STATUS_LABELS,
  computeMargin,
  type CampaignStatus,
} from "@/lib/campaigns";
import { formatMetric } from "@/lib/format";
import { toDateKey } from "@/lib/tz";

type SellerOption = { id: string; name: string };

type ItemDraft = {
  key: string; // local key for React
  sku: string;
  title: string;
  description: string;
  salePrice: string;
  promoPrice: string;
  cost: string;
};

function emptyItem(): ItemDraft {
  return {
    key: crypto.randomUUID(),
    sku: "",
    title: "",
    description: "",
    salePrice: "",
    promoPrice: "",
    cost: "",
  };
}

function parseMoney(value: string): number | null {
  if (!value.trim()) return null;
  const normalized = value.replace(/\./g, "").replace(",", ".");
  const n = Number(normalized);
  return Number.isFinite(n) ? n : null;
}

export type CampaignFormInitial = {
  id: string;
  name: string;
  productFamily: string | null;
  status: CampaignStatus;
  startDate: string;
  endDate: string | null;
  notes: string | null;
  sellerIds: string[];
  items: Array<{
    id?: string;
    sku: string;
    title: string;
    description: string | null;
    salePrice: number;
    promoPrice: number | null;
    cost: number | null;
  }>;
};

function moneyToString(n: number | null | undefined): string {
  if (n == null) return "";
  return n.toFixed(2).replace(".", ",");
}

export function CampaignForm({
  sellers,
  mode,
  initial,
}: {
  sellers: SellerOption[];
  mode: "create" | "edit";
  initial?: CampaignFormInitial;
}) {
  const router = useRouter();
  const [name, setName] = useState(initial?.name ?? "");
  const [productFamily, setProductFamily] = useState(initial?.productFamily ?? "");
  const [status, setStatus] = useState<CampaignStatus>(initial?.status ?? "em_aberto");
  // Default startDate = hoje (em modo create); edit preserva o valor do servidor.
  const [startDate, setStartDate] = useState(
    initial?.startDate ?? (mode === "create" ? toDateKey(new Date()) : ""),
  );
  const [endDate, setEndDate] = useState<string>(initial?.endDate ?? "");

  // Quando o status vira "finalizada" e a data fim ainda está vazia, preenche
  // automaticamente com hoje. Usuário pode editar/limpar depois.
  function handleStatusChange(next: CampaignStatus) {
    setStatus(next);
    if (next === "finalizada" && !endDate) {
      setEndDate(toDateKey(new Date()));
    }
  }
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [selectedSellers, setSelectedSellers] = useState<Set<string>>(
    new Set(initial?.sellerIds ?? []),
  );
  const [items, setItems] = useState<ItemDraft[]>(() => {
    if (initial?.items && initial.items.length > 0) {
      return initial.items.map((i) => ({
        key: crypto.randomUUID(),
        sku: i.sku,
        title: i.title,
        description: i.description ?? "",
        salePrice: moneyToString(i.salePrice),
        promoPrice: moneyToString(i.promoPrice),
        cost: moneyToString(i.cost),
      }));
    }
    return mode === "create" ? [emptyItem()] : [];
  });
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState("");
  const [pending, setPending] = useState(false);

  function toggleSeller(id: string) {
    setSelectedSellers((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function addItem() {
    setItems((prev) => [...prev, emptyItem()]);
  }

  function removeItem(key: string) {
    setItems((prev) => prev.filter((i) => i.key !== key));
  }

  function updateItem(key: string, field: keyof ItemDraft, value: string) {
    setItems((prev) => prev.map((i) => (i.key === key ? { ...i, [field]: value } : i)));
  }

  function applyPaste() {
    const lines = pasteText
      .split(/[\n,]/g)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) {
      setPasteOpen(false);
      return;
    }
    setItems((prev) => [
      ...prev.filter((i) => i.sku.trim() || i.title.trim()), // mantém linhas já preenchidas
      ...lines.map((sku) => ({ ...emptyItem(), sku })),
    ]);
    setPasteText("");
    setPasteOpen(false);
  }

  async function onSubmit() {
    if (!name.trim()) return toast.error("Nome obrigatório");
    if (!startDate) return toast.error("Data de início obrigatória");
    if (endDate && endDate < startDate)
      return toast.error("Data fim antes da início");

    // valida items: cada um precisa sku, title, salePrice
    const validItems: Array<{
      sku: string;
      title: string;
      description: string | null;
      salePrice: number;
      promoPrice: number | null;
      cost: number | null;
    }> = [];
    for (const i of items) {
      const sku = i.sku.trim();
      const title = i.title.trim();
      const sale = parseMoney(i.salePrice);
      if (!sku && !title && i.salePrice === "") continue; // linha vazia, ignora
      if (!sku) return toast.error("Item sem SKU");
      if (!title) return toast.error(`Item ${sku} sem título`);
      if (sale == null || sale < 0) return toast.error(`Item ${sku} sem preço de venda`);
      validItems.push({
        sku,
        title,
        description: i.description.trim() || null,
        salePrice: sale,
        promoPrice: parseMoney(i.promoPrice),
        cost: parseMoney(i.cost),
      });
    }

    setPending(true);
    try {
      const body = {
        name: name.trim(),
        productFamily: productFamily.trim() || null,
        status,
        startDate,
        endDate: endDate || null,
        notes: notes.trim() || null,
        sellerIds: Array.from(selectedSellers),
        items: validItems,
      };
      const url = mode === "create" ? "/api/campaigns" : `/api/campaigns/${initial!.id}`;
      const method = mode === "create" ? "POST" : "PATCH";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = (await res.json()) as { error?: string; campaign?: { id: string } };
      if (!res.ok) throw new Error(json.error ?? "Falha ao salvar");
      toast.success(mode === "create" ? "Campanha criada" : "Campanha atualizada");
      const id = mode === "create" ? json.campaign?.id : initial!.id;
      router.push(id ? `/cadastros/campanhas/${id}` : "/cadastros/campanhas");
      router.refresh();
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
          <CardTitle className="text-base">Informações</CardTitle>
          <CardDescription className="text-xs">
            Nome, produto, período, status, vendedores e notas.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2">
          <div className="space-y-2 md:col-span-2">
            <Label htmlFor="name">Nome *</Label>
            <Input
              id="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex.: Acabamento C40"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="family">Categoria do produto</Label>
            <Input
              id="family"
              value={productFamily}
              onChange={(e) => setProductFamily(e.target.value)}
              placeholder="Opcional"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="status">Status</Label>
            <Select
              value={status}
              onValueChange={(v) => handleStatusChange(v as CampaignStatus)}
            >
              <SelectTrigger id="status">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CAMPAIGN_STATUSES.map((s) => (
                  <SelectItem key={s} value={s}>
                    {CAMPAIGN_STATUS_LABELS[s]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>Data de início *</Label>
            <SingleDatePopover
              value={startDate ? new Date(`${startDate}T00:00:00`) : null}
              onChange={(d) => setStartDate(d ? toDateKey(d) : "")}
              placeholder="Selecione a data"
              triggerClassName="w-full"
            />
          </div>
          <div className="space-y-2">
            <Label>Data de fim</Label>
            <SingleDatePopover
              value={endDate ? new Date(`${endDate}T00:00:00`) : null}
              onChange={(d) => setEndDate(d ? toDateKey(d) : "")}
              placeholder="Em aberto"
              clearable
              triggerClassName="w-full"
            />
          </div>
          <div className="space-y-2 md:col-span-2">
            <Label>Vendedores</Label>
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button variant="outline" size="sm" className="justify-start">
                    {selectedSellers.size === 0
                      ? "Selecionar"
                      : `${selectedSellers.size} selecionado${selectedSellers.size === 1 ? "" : "s"}`}
                  </Button>
                }
              />
              <DropdownMenuContent align="start" className="w-56">
                {sellers.length === 0 ? (
                  <div className="px-2 py-1.5 text-xs text-muted-foreground">
                    Nenhum vendedor cadastrado.
                  </div>
                ) : (
                  sellers.map((s) => (
                    <label
                      key={s.id}
                      className="flex items-center gap-2 rounded-sm px-2 py-1.5 text-sm hover:bg-accent"
                    >
                      <Checkbox
                        checked={selectedSellers.has(s.id)}
                        onCheckedChange={() => toggleSeller(s.id)}
                      />
                      {s.name}
                    </label>
                  ))
                )}
              </DropdownMenuContent>
            </DropdownMenu>
            <div className="flex flex-wrap gap-1">
              {Array.from(selectedSellers).map((id) => {
                const s = sellers.find((x) => x.id === id);
                if (!s) return null;
                return (
                  <span
                    key={id}
                    className="inline-flex items-center rounded-full border border-border bg-muted px-2 py-0.5 text-[10px]"
                  >
                    {s.name}
                  </span>
                );
              })}
            </div>
          </div>
          <div className="space-y-2 md:col-span-2">
            <Label htmlFor="notes">Notas</Label>
            <Textarea
              id="notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Observações livres"
              rows={3}
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-3">
            <div>
              <CardTitle className="text-base">Anúncios planejados</CardTitle>
              <CardDescription className="text-xs">
                SKU + título + preços. Margem é calculada na hora.
              </CardDescription>
            </div>
            <div className="flex gap-2">
              <Button size="sm" variant="outline" onClick={() => setPasteOpen(true)}>
                Colar SKUs
              </Button>
              <Button size="sm" onClick={addItem}>
                <Plus className="mr-1 h-4 w-4" />
                Adicionar
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {items.length === 0 ? (
            <div className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">
              Sem items ainda. Clique &quot;Adicionar&quot; ou &quot;Colar SKUs&quot;.
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-[150px]">SKU *</TableHead>
                  <TableHead>Título *</TableHead>
                  <TableHead className="w-[110px]">Preço venda *</TableHead>
                  <TableHead className="w-[110px]">Preço promo</TableHead>
                  <TableHead className="w-[110px]">Custo</TableHead>
                  <TableHead className="w-[110px] text-right">Margem / promo</TableHead>
                  <TableHead className="w-[50px]"></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((i) => {
                  const sale = parseMoney(i.salePrice);
                  const promo = parseMoney(i.promoPrice);
                  const cost = parseMoney(i.cost);
                  const margin = computeMargin(sale, cost);
                  const promoMargin = computeMargin(promo, cost);
                  return (
                    <TableRow key={i.key}>
                      <TableCell>
                        <Input
                          value={i.sku}
                          onChange={(e) => updateItem(i.key, "sku", e.target.value)}
                          className="h-8"
                        />
                      </TableCell>
                      <TableCell>
                        <Input
                          value={i.title}
                          onChange={(e) => updateItem(i.key, "title", e.target.value)}
                          className="h-8"
                        />
                      </TableCell>
                      <TableCell>
                        <Input
                          value={i.salePrice}
                          onChange={(e) => updateItem(i.key, "salePrice", e.target.value)}
                          className="h-8"
                          placeholder="0,00"
                          inputMode="decimal"
                        />
                      </TableCell>
                      <TableCell>
                        <Input
                          value={i.promoPrice}
                          onChange={(e) => updateItem(i.key, "promoPrice", e.target.value)}
                          className="h-8"
                          placeholder="0,00"
                          inputMode="decimal"
                        />
                      </TableCell>
                      <TableCell>
                        <Input
                          value={i.cost}
                          onChange={(e) => updateItem(i.key, "cost", e.target.value)}
                          className="h-8"
                          placeholder="0,00"
                          inputMode="decimal"
                        />
                      </TableCell>
                      <TableCell className="text-right text-xs tabular-nums">
                        <div>{margin != null ? formatMetric(margin, "percent") : "—"}</div>
                        <div className="text-muted-foreground">
                          {promoMargin != null ? formatMetric(promoMargin, "percent") : "—"}
                        </div>
                      </TableCell>
                      <TableCell>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => removeItem(i.key)}
                          aria-label="Remover"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <div className="flex items-center justify-end gap-2">
        <Button variant="outline" onClick={() => router.back()} disabled={pending}>
          Cancelar
        </Button>
        <Button onClick={onSubmit} disabled={pending}>
          {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          {mode === "create" ? "Criar campanha" : "Salvar"}
        </Button>
      </div>

      <Dialog open={pasteOpen} onOpenChange={setPasteOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Colar lista de SKUs</DialogTitle>
            <DialogDescription>
              Um por linha ou separados por vírgula. Cria rows vazios pra você preencher o resto.
            </DialogDescription>
          </DialogHeader>
          <Textarea
            value={pasteText}
            onChange={(e) => setPasteText(e.target.value)}
            rows={8}
            placeholder={"26234//2576\n26234//1457"}
          />
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>Cancelar</DialogClose>
            <Button onClick={applyPaste}>Adicionar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
