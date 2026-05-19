"use client";

import { useState } from "react";
import { Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SkuSearchInput, type SkuOption } from "@/components/sku-search-input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";

export type CreateType = "simples" | "fabricado" | "kit";

type Component = {
  externalId: string;
  sku: string;
  name: string;
  quantity: string;
  unit: string | null;
  loadingUnit: boolean;
};

type FieldErrors = Partial<
  Record<"sku" | "name" | "gtin" | "unit" | "components" | "_global", string>
>;

type Props = {
  projectId: string;
  type: CreateType;
  onSuccess: () => void;
  onCancel: () => void;
};

const TYPE_LABEL: Record<CreateType, string> = {
  simples: "produto simples",
  fabricado: "produto fabricado",
  kit: "kit",
};

// Lista curta das unidades mais comuns no Tiny. Usuário pode digitar livre
// pra absorver casos atípicos (PAR, CX24, etc.).
const COMMON_UNITS = ["UN", "PC", "KG", "G", "M", "M2", "M3", "L", "ML", "CX"];

export function CreateTinyProductForm({
  projectId,
  type,
  onSuccess,
  onCancel,
}: Props) {
  const [sku, setSku] = useState("");
  const [name, setName] = useState("");
  const [gtin, setGtin] = useState("");
  const [unit, setUnit] = useState("UN");
  const [components, setComponents] = useState<Component[]>([]);
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});

  const needsComponents = type === "kit" || type === "fabricado";

  // Quando o usuário escolhe um componente via SkuSearchInput, fazemos uma
  // chamada extra pra resolver a `unidade` do Tiny (não é cacheada em
  // TinyProduct). Enquanto carrega, mostra spinner; em erro, fica null e o
  // usuário precisa conferir manualmente.
  async function onPickComponent(opt: SkuOption) {
    if (components.some((c) => c.externalId === opt.id)) {
      toast.info("Componente já adicionado.");
      return;
    }
    const draft: Component = {
      externalId: opt.id,
      sku: opt.sku,
      name: opt.name,
      quantity: "1",
      unit: null,
      loadingUnit: true,
    };
    setComponents((cs) => [...cs, draft]);
    try {
      const res = await fetch(
        `/api/integrations/tiny/products/${encodeURIComponent(opt.id)}`,
      );
      const json = (await res.json()) as { unit?: string | null; error?: string };
      const resolvedUnit = res.ok ? json.unit ?? null : null;
      setComponents((cs) =>
        cs.map((c) =>
          c.externalId === opt.id
            ? { ...c, unit: resolvedUnit, loadingUnit: false }
            : c,
        ),
      );
    } catch {
      setComponents((cs) =>
        cs.map((c) =>
          c.externalId === opt.id ? { ...c, loadingUnit: false } : c,
        ),
      );
    }
  }

  function updateComponentQty(externalId: string, qty: string) {
    setComponents((cs) =>
      cs.map((c) =>
        c.externalId === externalId ? { ...c, quantity: qty } : c,
      ),
    );
  }

  function removeComponent(externalId: string) {
    setComponents((cs) => cs.filter((c) => c.externalId !== externalId));
  }

  function validate(): FieldErrors {
    const e: FieldErrors = {};
    if (!sku.trim()) e.sku = "SKU obrigatório.";
    if (!name.trim()) e.name = "Nome obrigatório.";
    if (!gtin.trim()) e.gtin = "GTIN obrigatório.";
    if (!unit.trim()) e.unit = "Unidade obrigatória.";
    if (needsComponents) {
      if (components.length === 0) {
        e.components = `Adicione ao menos 1 componente do ${TYPE_LABEL[type]}.`;
      } else {
        for (const c of components) {
          const q = Number(c.quantity);
          if (!Number.isFinite(q) || q <= 0) {
            e.components = `Quantidade inválida em ${c.sku || c.name}.`;
            break;
          }
        }
      }
    }
    return e;
  }

  async function onSubmit() {
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length > 0) return;

    setPending(true);
    try {
      const res = await fetch("/api/integrations/tiny/products/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type,
          sku: sku.trim(),
          name: name.trim(),
          gtin: gtin.trim(),
          unit: unit.trim(),
          components: needsComponents
            ? components.map((c) => ({
                externalId: c.externalId,
                quantity: Number(c.quantity),
              }))
            : undefined,
          projectId,
        }),
      });
      const json = (await res.json()) as {
        error?: string;
        field?: string | null;
        product?: { sku: string };
      };
      if (!res.ok) {
        if (json.field && typeof json.field === "string") {
          setErrors({ [json.field]: json.error ?? "Erro" } as FieldErrors);
        } else {
          setErrors({ _global: json.error ?? "Falha ao criar produto." });
        }
        return;
      }
      toast.success(`Produto criado: ${json.product?.sku ?? sku}`);
      onSuccess();
    } catch (err) {
      setErrors({
        _global: err instanceof Error ? err.message : "Erro inesperado",
      });
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-xs text-muted-foreground">
          Cadastro rápido de {TYPE_LABEL[type]} no Tiny.
        </p>
        <Button
          variant="ghost"
          size="sm"
          type="button"
          onClick={onCancel}
          disabled={pending}
        >
          Voltar
        </Button>
      </div>

      {errors._global && (
        <div className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
          {errors._global}
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <FieldWrap label="SKU (Código)" error={errors.sku}>
          <Input
            value={sku}
            onChange={(e) => setSku(e.target.value)}
            placeholder="Ex.: ACAB-C40-001"
            aria-invalid={!!errors.sku}
          />
        </FieldWrap>
        <FieldWrap label="GTIN (Cód. de barras)" error={errors.gtin}>
          <Input
            value={gtin}
            onChange={(e) => setGtin(e.target.value)}
            placeholder="Ex.: 7891234567890"
            aria-invalid={!!errors.gtin}
          />
        </FieldWrap>
      </div>

      <FieldWrap label="Nome do produto" error={errors.name}>
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Ex.: Acabamento C40 preto"
          aria-invalid={!!errors.name}
        />
      </FieldWrap>

      <FieldWrap label="Unidade de medida" error={errors.unit}>
        <div className="flex gap-2">
          <Input
            value={unit}
            onChange={(e) => setUnit(e.target.value.toUpperCase())}
            placeholder="UN"
            className="w-24 font-mono uppercase"
            aria-invalid={!!errors.unit}
            maxLength={10}
          />
          <div className="flex flex-wrap gap-1">
            {COMMON_UNITS.map((u) => (
              <button
                key={u}
                type="button"
                onClick={() => setUnit(u)}
                className={cn(
                  "rounded-full border px-2 py-0.5 text-xs",
                  unit === u
                    ? "border-accent bg-accent/10 text-foreground"
                    : "border-border bg-muted text-muted-foreground hover:bg-muted/70",
                )}
              >
                {u}
              </button>
            ))}
          </div>
        </div>
      </FieldWrap>

      {needsComponents && (
        <div className="space-y-2">
          <Label>
            {type === "kit"
              ? "Componentes do kit"
              : "Matérias-primas / componentes"}
          </Label>
          <SkuSearchInput
            onSelect={onPickComponent}
            placeholder="Buscar SKU ou Nome do componente..."
          />
          {errors.components && (
            <p className="text-xs text-destructive">{errors.components}</p>
          )}
          {components.length > 0 && (
            <div className="rounded-md border">
              <Table className="table-fixed">
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-[120px]">SKU</TableHead>
                    <TableHead>Nome</TableHead>
                    <TableHead className="w-[90px] text-right">Qtd</TableHead>
                    <TableHead className="w-[70px]">Un.</TableHead>
                    <TableHead className="w-[44px]"></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {components.map((c) => (
                    <TableRow key={c.externalId}>
                      <TableCell className="truncate font-mono text-xs">
                        {c.sku}
                      </TableCell>
                      <TableCell className="truncate text-xs">
                        {c.name}
                      </TableCell>
                      <TableCell>
                        <Input
                          type="number"
                          min="0"
                          step="0.001"
                          inputMode="decimal"
                          value={c.quantity}
                          onChange={(e) =>
                            updateComponentQty(c.externalId, e.target.value)
                          }
                          className="h-8 w-full text-right"
                        />
                      </TableCell>
                      <TableCell className="text-xs">
                        {c.loadingUnit ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />
                        ) : (
                          <span className="font-mono">{c.unit ?? "—"}</span>
                        )}
                      </TableCell>
                      <TableCell className="p-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          type="button"
                          onClick={() => removeComponent(c.externalId)}
                          aria-label="Remover componente"
                          className="h-7 w-7 p-0"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </div>
      )}

      <div className="flex justify-end gap-2 pt-2">
        <Button
          type="button"
          variant="outline"
          onClick={onCancel}
          disabled={pending}
        >
          Cancelar
        </Button>
        <Button type="button" onClick={onSubmit} disabled={pending}>
          {pending ? (
            <>
              <Loader2 className="mr-1 h-4 w-4 animate-spin" />
              Criando…
            </>
          ) : (
            "Criar no Tiny + adicionar"
          )}
        </Button>
      </div>
    </div>
  );
}

function FieldWrap({
  label,
  error,
  children,
}: {
  label: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1">
      <Label className="text-xs">{label}</Label>
      {children}
      {error && <p className="text-[11px] text-destructive">{error}</p>}
    </div>
  );
}
