"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronsUpDown, Loader2, Search } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

// Editor de dados de anúncio por item × marketplace × conta. V1 traz apenas
// título e descrição. Quando o scope é "Todos {marketplace}", o checkbox de
// override fica oculto — esses são os defaults. Quando o scope é uma conta
// específica, cada campo tem checkbox "Diferente de Todos" que ativa o
// override; sem marcar, o campo herda do default.

type Scope = {
  marketplace: string;
  accountId: string | null;
  label: string;
};

type AdRow = {
  marketplace: string;
  accountId: string | null;
  title: string | null;
  titleOverride: boolean;
  description: string | null;
  descriptionOverride: boolean;
  categoryId: string | null;
  categoryPath: string | null;
  categoryOverride: boolean;
  attributesJson: string | null;
  attributesOverride: boolean;
  packagingJson: string | null;
  packagingOverride: boolean;
  condition: "new" | "used" | null;
  conditionOverride: boolean;
};

type Condition = "new" | "used";

type Dimensions = {
  height?: number | null;
  width?: number | null;
  depth?: number | null;
  weight?: number | null;
};

type PackagingData = {
  hasFactoryBox: boolean | null;
  factoryBox?: Dimensions;
  hasExtraPackaging?: boolean | null;
  shipping?: Dimensions;
};

function parsePackaging(json: string | null): PackagingData {
  if (!json) return { hasFactoryBox: null };
  try {
    const parsed = JSON.parse(json) as PackagingData;
    if (parsed && typeof parsed === "object") return parsed;
  } catch {
    // ignora
  }
  return { hasFactoryBox: null };
}

// Schema dos atributos vindos do `/api/integrations/mercadolivre/categories/{id}/attributes`.
type MlAttribute = {
  id: string;
  name: string;
  valueType: string;
  values: { id?: string; name?: string }[];
  allowedUnits: { id: string; name: string }[];
  defaultUnit: string | null;
  hint: string | null;
  maxLength: number | null;
  required: boolean;
};

// Estrutura que persistimos em `attributesJson` (mapa id → valor).
type AttributeValueMap = Record<
  string,
  { value_name?: string; value_id?: string }
>;

function parseAttrs(json: string | null): AttributeValueMap {
  if (!json) return {};
  try {
    const parsed = JSON.parse(json) as unknown;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as AttributeValueMap;
    }
  } catch {
    // ignora — JSON inválido vira mapa vazio
  }
  return {};
}

type ApiResponse = {
  scopes: Scope[];
  ads: AdRow[];
};

function scopeKey(s: { marketplace: string; accountId: string | null }) {
  return `${s.marketplace}::${s.accountId ?? "ALL"}`;
}

function findAd(ads: AdRow[], scope: Scope): AdRow | undefined {
  return ads.find(
    (a) => a.marketplace === scope.marketplace && a.accountId === scope.accountId,
  );
}

function defaultAdFor(marketplace: string, ads: AdRow[]): AdRow | undefined {
  return ads.find((a) => a.marketplace === marketplace && a.accountId === null);
}

type Props = {
  campaignId: string;
  item: { id: string; sku: string; name: string } | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

export function CampaignItemAdDialog({
  campaignId,
  item,
  open,
  onOpenChange,
}: Props) {
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [scopes, setScopes] = useState<Scope[]>([]);
  const [ads, setAds] = useState<AdRow[]>([]);
  const [scopeIdx, setScopeIdx] = useState<number>(0);
  // Estado local do form (espelha a row em edição). Salvar persiste; trocar
  // scope sem salvar perde mudanças locais (mostra confirm via dirty flag).
  const [titleValue, setTitleValue] = useState("");
  const [titleOverride, setTitleOverride] = useState(false);
  const [descriptionValue, setDescriptionValue] = useState("");
  const [descriptionOverride, setDescriptionOverride] = useState(false);
  // Categoria: id (MLB123…) + path display ("Casa > …"). Override é o mesmo
  // mecanismo dos outros campos. Picker abre num modal separado.
  const [categoryIdValue, setCategoryIdValue] = useState<string | null>(null);
  const [categoryPathValue, setCategoryPathValue] = useState<string | null>(
    null,
  );
  const [categoryOverride, setCategoryOverride] = useState(false);
  const [categoryPickerOpen, setCategoryPickerOpen] = useState(false);
  // Atributos: state local em AttributeValueMap (id → {value_name, value_id}).
  // Persiste como JSON em CampaignItemAd.attributesJson.
  const [attrValues, setAttrValues] = useState<AttributeValueMap>({});
  const [attrOverride, setAttrOverride] = useState(false);
  // Definição dos atributos da categoria atual (vem do ML; carregado on demand).
  const [attrDefs, setAttrDefs] = useState<MlAttribute[]>([]);
  const [attrLoading, setAttrLoading] = useState(false);
  const [packaging, setPackaging] = useState<PackagingData>({
    hasFactoryBox: null,
  });
  const [packagingOverride, setPackagingOverride] = useState(false);
  const [conditionValue, setConditionValue] = useState<Condition | null>(null);
  const [conditionOverride, setConditionOverride] = useState(false);

  const currentScope = scopes[scopeIdx];
  const isAllScope = currentScope?.accountId === null;
  const defaultAd = useMemo(
    () => (currentScope ? defaultAdFor(currentScope.marketplace, ads) : undefined),
    [currentScope, ads],
  );

  // Carrega dados ao abrir.
  useEffect(() => {
    if (!open || !item) return;
    let cancelled = false;
    setLoading(true);
    (async () => {
      try {
        const res = await fetch(
          `/api/campaigns/${campaignId}/items/${item.id}/ads`,
        );
        const json = (await res.json()) as ApiResponse | { error: string };
        if (cancelled) return;
        if (!res.ok || !("scopes" in json)) {
          throw new Error(
            "error" in json ? json.error : "Falha ao carregar dados",
          );
        }
        setScopes(json.scopes);
        setAds(json.ads);
        setScopeIdx(0);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Erro inesperado");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, item, campaignId]);

  // Quando troca scope ou ads mudam, atualiza form com a row correspondente.
  useEffect(() => {
    if (!currentScope) return;
    const row = findAd(ads, currentScope);
    setTitleValue(row?.title ?? "");
    setTitleOverride(row?.titleOverride ?? false);
    setDescriptionValue(row?.description ?? "");
    setDescriptionOverride(row?.descriptionOverride ?? false);
    setCategoryIdValue(row?.categoryId ?? null);
    setCategoryPathValue(row?.categoryPath ?? null);
    setCategoryOverride(row?.categoryOverride ?? false);
    setAttrValues(parseAttrs(row?.attributesJson ?? null));
    setAttrOverride(row?.attributesOverride ?? false);
    setPackaging(parsePackaging(row?.packagingJson ?? null));
    setPackagingOverride(row?.packagingOverride ?? false);
    setConditionValue(row?.condition ?? null);
    setConditionOverride(row?.conditionOverride ?? false);
  }, [scopeIdx, currentScope, ads]);

  async function onSave() {
    if (!currentScope || !item) return;
    setSaving(true);
    try {
      const res = await fetch(
        `/api/campaigns/${campaignId}/items/${item.id}/ads`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            marketplace: currentScope.marketplace,
            accountId: currentScope.accountId,
            title: titleValue || null,
            // No scope "Todos", override não tem significado — força true pra
            // que o backend saiba que o valor é o canônico do default.
            titleOverride: isAllScope ? true : titleOverride,
            description: descriptionValue || null,
            descriptionOverride: isAllScope ? true : descriptionOverride,
            categoryId: categoryIdValue,
            categoryPath: categoryPathValue,
            categoryOverride: isAllScope ? true : categoryOverride,
            attributesJson:
              Object.keys(attrValues).length > 0
                ? JSON.stringify(attrValues)
                : null,
            attributesOverride: isAllScope ? true : attrOverride,
            packagingJson:
              packaging.hasFactoryBox === null
                ? null
                : JSON.stringify(packaging),
            packagingOverride: isAllScope ? true : packagingOverride,
            condition: conditionValue,
            conditionOverride: isAllScope ? true : conditionOverride,
          }),
        },
      );
      const json = (await res.json()) as { ad?: AdRow; error?: string };
      if (!res.ok || !json.ad) {
        throw new Error(json.error ?? "Falha ao salvar");
      }
      // Atualiza ads locais (substitui a row do scope ou adiciona).
      setAds((prev) => {
        const without = prev.filter(
          (a) =>
            !(
              a.marketplace === currentScope.marketplace &&
              a.accountId === currentScope.accountId
            ),
        );
        return [...without, json.ad!];
      });
      toast.success("Salvo.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro inesperado");
    } finally {
      setSaving(false);
    }
  }

  // Valor exibido em campos overridable: se override está marcado, mostra o
  // valor local; senão, mostra o default herdado (read-only visual).
  const effectiveTitle =
    isAllScope || titleOverride ? titleValue : defaultAd?.title ?? "";
  const effectiveDescription =
    isAllScope || descriptionOverride
      ? descriptionValue
      : defaultAd?.description ?? "";
  const effectiveCategoryPath =
    isAllScope || categoryOverride
      ? categoryPathValue
      : defaultAd?.categoryPath ?? null;
  const effectiveCategoryId =
    isAllScope || categoryOverride
      ? categoryIdValue
      : defaultAd?.categoryId ?? null;
  const categoryFieldEnabled = isAllScope || categoryOverride;
  // Atributos: mesma lógica de herança. Quando não override, valores vêm do
  // default (parseado on demand).
  const effectiveAttrValues = useMemo<AttributeValueMap>(
    () =>
      isAllScope || attrOverride
        ? attrValues
        : parseAttrs(defaultAd?.attributesJson ?? null),
    [isAllScope, attrOverride, attrValues, defaultAd?.attributesJson],
  );
  const attrFieldEnabled = isAllScope || attrOverride;
  const effectivePackaging = useMemo<PackagingData>(
    () =>
      isAllScope || packagingOverride
        ? packaging
        : parsePackaging(defaultAd?.packagingJson ?? null),
    [isAllScope, packagingOverride, packaging, defaultAd?.packagingJson],
  );
  const packagingFieldEnabled = isAllScope || packagingOverride;
  const effectiveCondition: Condition | null =
    isAllScope || conditionOverride
      ? conditionValue
      : (defaultAd?.condition ?? null);
  const conditionFieldEnabled = isAllScope || conditionOverride;
  // Só ML tem categoria no V1; Shopee no futuro pode ter outra árvore.
  const isMercadoLivre = currentScope?.marketplace === "MERCADO_LIVRE";

  // Carrega definição de atributos da categoria efetiva quando muda. Cache
  // implícito via React state — re-fetch só se categoryId muda.
  useEffect(() => {
    if (!isMercadoLivre || !effectiveCategoryId) {
      setAttrDefs([]);
      return;
    }
    let cancelled = false;
    setAttrLoading(true);
    (async () => {
      try {
        const res = await fetch(
          `/api/integrations/mercadolivre/categories/${encodeURIComponent(
            effectiveCategoryId,
          )}/attributes`,
        );
        const json = (await res.json()) as
          | { attributes: MlAttribute[] }
          | { error: string };
        if (cancelled) return;
        if (res.ok && "attributes" in json) {
          setAttrDefs(json.attributes);
        } else {
          setAttrDefs([]);
        }
      } catch {
        if (!cancelled) setAttrDefs([]);
      } finally {
        if (!cancelled) setAttrLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [effectiveCategoryId, isMercadoLivre]);

  function updateAttrValue(
    attrId: string,
    value: { value_name?: string; value_id?: string } | null,
  ) {
    setAttrValues((prev) => {
      const next = { ...prev };
      if (!value || (!value.value_name && !value.value_id)) {
        delete next[attrId];
      } else {
        next[attrId] = value;
      }
      return next;
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90vh] flex-col sm:max-w-[640px]">
        <DialogHeader>
          <DialogTitle>Editar anúncio</DialogTitle>
          <DialogDescription>
            {item ? (
              <>
                <span className="font-mono">{item.sku}</span> · {item.name}
              </>
            ) : null}
          </DialogDescription>
        </DialogHeader>

        <div className="-mx-4 flex-1 overflow-y-auto px-4">
        {loading ? (
          <div className="flex items-center justify-center py-8 text-sm text-muted-foreground">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Carregando…
          </div>
        ) : scopes.length === 0 ? (
          <div className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">
            Nenhum marketplace conectado. Conecte uma loja em /integracoes pra
            poder criar anúncios.
          </div>
        ) : (
          <div className="space-y-4">
            <div className="space-y-1">
              <Label className="text-xs">Marketplace · Conta</Label>
              <ScopePicker
                scopes={scopes}
                selectedIdx={scopeIdx}
                onSelect={setScopeIdx}
              />
              {!isAllScope && (
                <p className="text-[11px] text-muted-foreground">
                  Campos sem override herdam do scope &ldquo;Todas as
                  contas&rdquo;.
                </p>
              )}
            </div>

            <FieldGroup
              label="Título"
              isAllScope={isAllScope}
              override={titleOverride}
              onOverrideChange={setTitleOverride}
              defaultValue={defaultAd?.title ?? ""}
            >
              <Input
                value={effectiveTitle}
                onChange={(e) => setTitleValue(e.target.value)}
                disabled={!isAllScope && !titleOverride}
                placeholder="Ex.: Acabamento C40 preto..."
                maxLength={200}
              />
            </FieldGroup>

            <FieldGroup
              label="Descrição"
              isAllScope={isAllScope}
              override={descriptionOverride}
              onOverrideChange={setDescriptionOverride}
              defaultValue={defaultAd?.description ?? ""}
            >
              <Textarea
                value={effectiveDescription}
                onChange={(e) => setDescriptionValue(e.target.value)}
                disabled={!isAllScope && !descriptionOverride}
                placeholder="Descrição completa do anúncio…"
                rows={5}
                maxLength={5000}
              />
            </FieldGroup>

            {isMercadoLivre && (
              <FieldGroup
                label="Categoria"
                isAllScope={isAllScope}
                override={categoryOverride}
                onOverrideChange={setCategoryOverride}
                defaultValue={defaultAd?.categoryPath ?? ""}
              >
                <div className="flex gap-2">
                  <div className="flex-1 rounded-md border border-input bg-background px-3 py-2 text-sm">
                    {effectiveCategoryPath ? (
                      <span className="text-foreground">
                        {effectiveCategoryPath}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">
                        Nenhuma categoria selecionada
                      </span>
                    )}
                    {effectiveCategoryId && (
                      <span className="ml-2 font-mono text-[10px] text-muted-foreground">
                        ({effectiveCategoryId})
                      </span>
                    )}
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setCategoryPickerOpen(true)}
                    disabled={!categoryFieldEnabled}
                  >
                    {effectiveCategoryPath ? "Alterar" : "Selecionar"}
                  </Button>
                  {effectiveCategoryPath && categoryFieldEnabled && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setCategoryIdValue(null);
                        setCategoryPathValue(null);
                      }}
                    >
                      Limpar
                    </Button>
                  )}
                </div>
              </FieldGroup>
            )}

            {isMercadoLivre && effectiveCategoryId && (
              <FieldGroup
                label="Características"
                isAllScope={isAllScope}
                override={attrOverride}
                onOverrideChange={setAttrOverride}
                defaultValue=""
              >
                <AttributesForm
                  defs={attrDefs}
                  loading={attrLoading}
                  values={effectiveAttrValues}
                  disabled={!attrFieldEnabled}
                  onChange={updateAttrValue}
                />
              </FieldGroup>
            )}

            {isMercadoLivre && (
              <FieldGroup
                label="Embalagem e dimensões"
                isAllScope={isAllScope}
                override={packagingOverride}
                onOverrideChange={setPackagingOverride}
                defaultValue=""
              >
                <PackagingForm
                  value={effectivePackaging}
                  disabled={!packagingFieldEnabled}
                  onChange={setPackaging}
                />
              </FieldGroup>
            )}

            {isMercadoLivre && (
              <FieldGroup
                label="Condição"
                isAllScope={isAllScope}
                override={conditionOverride}
                onOverrideChange={setConditionOverride}
                defaultValue={
                  defaultAd?.condition === "new"
                    ? "Novo"
                    : defaultAd?.condition === "used"
                      ? "Usado"
                      : ""
                }
              >
                <div className="flex gap-2">
                  <RadioPill
                    label="Novo"
                    selected={effectiveCondition === "new"}
                    disabled={!conditionFieldEnabled}
                    onClick={() => setConditionValue("new")}
                  />
                  <RadioPill
                    label="Usado"
                    selected={effectiveCondition === "used"}
                    disabled={!conditionFieldEnabled}
                    onClick={() => setConditionValue("used")}
                  />
                </div>
              </FieldGroup>
            )}

            <div className="rounded-md border border-dashed bg-muted/30 p-3 text-[11px] text-muted-foreground">
              Próximas iterações: fotos, publicação no Mercado Livre.
            </div>
          </div>
        )}
        </div>

        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>Fechar</DialogClose>
          <Button
            onClick={onSave}
            disabled={loading || saving || scopes.length === 0}
          >
            {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Salvar
          </Button>
        </DialogFooter>
      </DialogContent>

      <CategoryPickerDialog
        open={categoryPickerOpen}
        onOpenChange={setCategoryPickerOpen}
        suggestedQuery={titleValue || item?.name || ""}
        onPick={(picked) => {
          setCategoryIdValue(picked.id);
          setCategoryPathValue(picked.path);
          setCategoryPickerOpen(false);
        }}
      />
    </Dialog>
  );
}

function CategoryPickerDialog({
  open,
  onOpenChange,
  suggestedQuery,
  onPick,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  suggestedQuery: string;
  onPick: (picked: { id: string; path: string }) => void;
}) {
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<
    {
      categoryId: string;
      categoryName: string;
      domainName: string | null;
    }[]
  >([]);
  const [searching, setSearching] = useState(false);
  const [resolving, setResolving] = useState<string | null>(null);
  const reqIdRef = useRef(0);

  // Pré-popula query com título/SKU do item ao abrir.
  useEffect(() => {
    if (open) {
      setQuery(suggestedQuery);
    } else {
      setItems([]);
      setSearching(false);
    }
  }, [open, suggestedQuery]);

  // Busca debounced enquanto digita (300ms, mínimo 2 chars).
  useEffect(() => {
    const trimmed = query.trim();
    if (!open || trimmed.length < 2) {
      setItems([]);
      return;
    }
    const myId = ++reqIdRef.current;
    setSearching(true);
    const handle = setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/integrations/mercadolivre/categories/search?q=${encodeURIComponent(trimmed)}`,
        );
        const json = (await res.json()) as
          | {
              items: {
                categoryId: string;
                categoryName: string;
                domainName: string | null;
              }[];
            }
          | { error: string };
        if (myId !== reqIdRef.current) return;
        if (!res.ok || !("items" in json)) {
          toast.error("error" in json ? json.error : "Falha na busca");
          setItems([]);
          return;
        }
        setItems(json.items);
      } catch (err) {
        if (myId === reqIdRef.current) {
          toast.error(err instanceof Error ? err.message : "Erro de rede");
        }
      } finally {
        if (myId === reqIdRef.current) setSearching(false);
      }
    }, 300);
    return () => clearTimeout(handle);
  }, [query, open]);

  // Ao escolher, busca path_from_root pra montar o display completo.
  async function handlePick(categoryId: string, fallbackName: string) {
    setResolving(categoryId);
    try {
      const res = await fetch(
        `/api/integrations/mercadolivre/categories/${encodeURIComponent(categoryId)}`,
      );
      const json = (await res.json()) as
        | { id: string; path: string }
        | { error: string };
      if (res.ok && "path" in json) {
        onPick({ id: json.id, path: json.path });
      } else {
        // Fallback: usa só o nome se o resolve falhar.
        onPick({ id: categoryId, path: fallbackName });
      }
    } catch {
      onPick({ id: categoryId, path: fallbackName });
    } finally {
      setResolving(null);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[560px]">
        <DialogHeader>
          <DialogTitle>Categoria do Mercado Livre</DialogTitle>
          <DialogDescription>
            Digite o nome do produto e o ML sugere as categorias mais
            relacionadas.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Ex.: cabide duplo veneza preto…"
              className="pl-8"
            />
            {searching && (
              <Loader2 className="absolute right-2.5 top-2.5 h-4 w-4 animate-spin text-muted-foreground" />
            )}
          </div>
          <div className="max-h-72 overflow-y-auto rounded-md border">
            {query.trim().length < 2 ? (
              <div className="p-4 text-center text-xs text-muted-foreground">
                Digite ao menos 2 letras pra buscar.
              </div>
            ) : items.length === 0 && !searching ? (
              <div className="p-4 text-center text-xs text-muted-foreground">
                Nenhuma categoria encontrada.
              </div>
            ) : (
              <ul>
                {items.map((c) => (
                  <li key={c.categoryId}>
                    <button
                      type="button"
                      onClick={() => handlePick(c.categoryId, c.categoryName)}
                      disabled={resolving === c.categoryId}
                      className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left hover:bg-muted disabled:opacity-50"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-medium">
                          {c.categoryName}
                        </div>
                        <div className="text-[10px] text-muted-foreground">
                          {c.domainName && <span>{c.domainName} · </span>}
                          <span className="font-mono">{c.categoryId}</span>
                        </div>
                      </div>
                      {resolving === c.categoryId && (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>
            Cancelar
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function PackagingForm({
  value,
  disabled,
  onChange,
}: {
  value: PackagingData;
  disabled: boolean;
  onChange: (next: PackagingData) => void;
}) {
  function setHasFactoryBox(v: boolean) {
    onChange({
      hasFactoryBox: v,
      factoryBox: v ? value.factoryBox ?? {} : undefined,
      hasExtraPackaging: v ? value.hasExtraPackaging ?? null : null,
      shipping: v ? value.shipping : value.shipping ?? {},
    });
  }
  function setHasExtra(v: boolean) {
    onChange({
      ...value,
      hasExtraPackaging: v,
      shipping: v ? value.shipping ?? {} : undefined,
    });
  }
  function setFactoryDim(field: keyof Dimensions, n: number | null) {
    onChange({
      ...value,
      factoryBox: { ...(value.factoryBox ?? {}), [field]: n },
    });
  }
  function setShippingDim(field: keyof Dimensions, n: number | null) {
    onChange({
      ...value,
      shipping: { ...(value.shipping ?? {}), [field]: n },
    });
  }

  const yes = value.hasFactoryBox === true;
  const no = value.hasFactoryBox === false;
  const extraYes = value.hasExtraPackaging === true;
  const extraNo = value.hasExtraPackaging === false;

  return (
    <div className="space-y-3 rounded-md border bg-muted/10 p-3">
      <div className="space-y-1">
        <p className="text-[12px] font-medium">
          Seu produto tem uma caixa, saco ou embalagem de fábrica?
        </p>
        <div className="flex gap-2">
          <RadioPill
            label="Sim"
            selected={yes}
            disabled={disabled}
            onClick={() => setHasFactoryBox(true)}
          />
          <RadioPill
            label="Não"
            selected={no}
            disabled={disabled}
            onClick={() => setHasFactoryBox(false)}
          />
        </div>
      </div>

      {yes && (
        <>
          <DimensionsGrid
            title="Embalagem de fábrica"
            value={value.factoryBox ?? {}}
            disabled={disabled}
            onChange={setFactoryDim}
          />
          <div className="space-y-1">
            <p className="text-[12px] font-medium">
              Vai incluir uma embalagem adicional pra enviar ao comprador?
            </p>
            <div className="flex gap-2">
              <RadioPill
                label="Sim, vou adicionar"
                selected={extraYes}
                disabled={disabled}
                onClick={() => setHasExtra(true)}
              />
              <RadioPill
                label="Não, envio com a de fábrica"
                selected={extraNo}
                disabled={disabled}
                onClick={() => setHasExtra(false)}
              />
            </div>
          </div>
          {extraYes && (
            <DimensionsGrid
              title="Embalagem final de envio"
              value={value.shipping ?? {}}
              disabled={disabled}
              onChange={setShippingDim}
            />
          )}
          {extraNo && (
            <p className="text-[11px] italic text-muted-foreground">
              Dimensões de envio iguais às de fábrica.
            </p>
          )}
        </>
      )}

      {no && (
        <DimensionsGrid
          title="Dimensões de envio"
          value={value.shipping ?? {}}
          disabled={disabled}
          onChange={setShippingDim}
        />
      )}
    </div>
  );
}

function DimensionsGrid({
  title,
  value,
  disabled,
  onChange,
}: {
  title: string;
  value: Dimensions;
  disabled: boolean;
  onChange: (field: keyof Dimensions, n: number | null) => void;
}) {
  return (
    <div className="space-y-1">
      <p className="text-[11px] font-medium text-muted-foreground">{title}</p>
      <div className="grid grid-cols-4 gap-2">
        <DimInput
          label="Altura (cm)"
          value={value.height ?? null}
          disabled={disabled}
          onChange={(n) => onChange("height", n)}
        />
        <DimInput
          label="Largura (cm)"
          value={value.width ?? null}
          disabled={disabled}
          onChange={(n) => onChange("width", n)}
        />
        <DimInput
          label="Profundidade (cm)"
          value={value.depth ?? null}
          disabled={disabled}
          onChange={(n) => onChange("depth", n)}
        />
        <DimInput
          label="Peso (kg)"
          value={value.weight ?? null}
          disabled={disabled}
          onChange={(n) => onChange("weight", n)}
        />
      </div>
    </div>
  );
}

function DimInput({
  label,
  value,
  disabled,
  onChange,
}: {
  label: string;
  value: number | null;
  disabled: boolean;
  onChange: (n: number | null) => void;
}) {
  return (
    <div className="space-y-0.5">
      <Label className="text-[10px] text-muted-foreground">{label}</Label>
      <Input
        type="number"
        step="0.01"
        min="0"
        inputMode="decimal"
        value={value ?? ""}
        disabled={disabled}
        onChange={(e) => {
          const raw = e.target.value;
          if (!raw) return onChange(null);
          const n = Number(raw);
          onChange(Number.isFinite(n) ? n : null);
        }}
        className="h-8 text-right"
      />
    </div>
  );
}

function RadioPill({
  label,
  selected,
  disabled,
  onClick,
}: {
  label: string;
  selected: boolean;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "rounded-full border px-3 py-1 text-xs transition-colors disabled:opacity-50",
        selected
          ? "border-accent bg-accent/10 text-foreground"
          : "border-border bg-muted text-muted-foreground hover:bg-muted/70",
      )}
    >
      {label}
    </button>
  );
}

function AttributesForm({
  defs,
  loading,
  values,
  disabled,
  onChange,
}: {
  defs: MlAttribute[];
  loading: boolean;
  values: AttributeValueMap;
  disabled: boolean;
  onChange: (
    attrId: string,
    v: { value_name?: string; value_id?: string } | null,
  ) => void;
}) {
  if (loading) {
    return (
      <div className="flex items-center gap-2 py-2 text-xs text-muted-foreground">
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
        Carregando características…
      </div>
    );
  }
  if (defs.length === 0) {
    return (
      <p className="py-2 text-xs text-muted-foreground">
        Esta categoria não tem características obrigatórias.
      </p>
    );
  }
  return (
    <div className="space-y-3 rounded-md border bg-muted/10 p-3">
      {defs.map((def) => {
        const current = values[def.id];
        return (
          <div key={def.id} className="space-y-1">
            <Label className="flex items-center gap-1 text-[11px]">
              <span className="font-medium">{def.name}</span>
              {def.required && (
                <span className="text-[9px] uppercase text-destructive">
                  obrigatório
                </span>
              )}
            </Label>
            {def.valueType === "list" ? (
              <select
                value={current?.value_id ?? ""}
                onChange={(e) => {
                  const valueId = e.target.value;
                  if (!valueId) {
                    onChange(def.id, null);
                    return;
                  }
                  const v = def.values.find((x) => x.id === valueId);
                  onChange(def.id, {
                    value_id: valueId,
                    value_name: v?.name ?? "",
                  });
                }}
                disabled={disabled}
                className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
              >
                <option value="">— escolha —</option>
                {def.values.map((v) => (
                  <option key={v.id ?? v.name} value={v.id ?? ""}>
                    {v.name}
                  </option>
                ))}
              </select>
            ) : def.valueType === "boolean" ? (
              <div className="flex items-center gap-2">
                <Checkbox
                  checked={current?.value_name === "Sim"}
                  onCheckedChange={(checked) =>
                    onChange(def.id, {
                      value_name: checked === true ? "Sim" : "Não",
                    })
                  }
                  disabled={disabled}
                />
                <span className="text-xs text-muted-foreground">
                  {current?.value_name === "Sim" ? "Sim" : "Não"}
                </span>
              </div>
            ) : def.valueType === "number_unit" ? (
              <NumberUnitField
                value={current?.value_name ?? ""}
                allowedUnits={def.allowedUnits}
                defaultUnit={def.defaultUnit}
                disabled={disabled}
                onChange={(v) =>
                  onChange(def.id, v ? { value_name: v } : null)
                }
              />
            ) : (
              <Input
                value={current?.value_name ?? ""}
                onChange={(e) =>
                  onChange(
                    def.id,
                    e.target.value ? { value_name: e.target.value } : null,
                  )
                }
                disabled={disabled}
                maxLength={def.maxLength ?? undefined}
                placeholder={def.hint ?? undefined}
                className="h-9"
              />
            )}
            {def.hint && (
              <p className="text-[10px] text-muted-foreground">{def.hint}</p>
            )}
          </div>
        );
      })}
    </div>
  );
}

// "number_unit" no ML: ex.: "10 cm", "1.5 kg". UI mostra input numérico +
// dropdown de unidades aceitas. Salvamos o `value_name` formatado.
function NumberUnitField({
  value,
  allowedUnits,
  defaultUnit,
  disabled,
  onChange,
}: {
  value: string;
  allowedUnits: { id: string; name: string }[];
  defaultUnit: string | null;
  disabled: boolean;
  onChange: (v: string) => void;
}) {
  // Parse "10 cm" → { num: "10", unit: "cm" }.
  const match = value.match(/^(.*?)\s*([^\s]*)$/);
  const initialNum = match?.[1]?.trim() ?? "";
  const initialUnit =
    match?.[2]?.trim() || defaultUnit || allowedUnits[0]?.name || "";
  const [num, setNum] = useState(initialNum);
  const [unit, setUnit] = useState(initialUnit);
  useEffect(() => {
    setNum(initialNum);
    setUnit(initialUnit);
    // intencional: só re-sincroniza quando o `value` externo muda
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  function fire(n: string, u: string) {
    const trimmed = n.trim();
    onChange(trimmed ? `${trimmed} ${u}` : "");
  }
  return (
    <div className="flex gap-2">
      <Input
        type="number"
        step="any"
        inputMode="decimal"
        value={num}
        onChange={(e) => {
          setNum(e.target.value);
          fire(e.target.value, unit);
        }}
        disabled={disabled}
        className="h-9"
      />
      <select
        value={unit}
        onChange={(e) => {
          setUnit(e.target.value);
          fire(num, e.target.value);
        }}
        disabled={disabled}
        className="h-9 w-24 rounded-md border border-input bg-background px-2 text-sm"
      >
        {allowedUnits.map((u) => (
          <option key={u.id} value={u.name}>
            {u.name}
          </option>
        ))}
      </select>
    </div>
  );
}

function ScopePicker({
  scopes,
  selectedIdx,
  onSelect,
}: {
  scopes: Scope[];
  selectedIdx: number;
  onSelect: (idx: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement | null>(null);
  const selected = scopes[selectedIdx];

  // Agrupa por marketplace pra render visual; filtro casa em label inteiro
  // (case-insensitive, sem acento — usuário pode digitar "bruen" ou "todas").
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const grouped = new Map<string, { idx: number; scope: Scope }[]>();
    scopes.forEach((s, idx) => {
      if (q && !s.label.toLowerCase().includes(q)) return;
      const key = s.marketplace;
      if (!grouped.has(key)) grouped.set(key, []);
      grouped.get(key)!.push({ idx, scope: s });
    });
    return grouped;
  }, [scopes, query]);

  const totalFiltered = useMemo(
    () => [...filtered.values()].reduce((a, l) => a + l.length, 0),
    [filtered],
  );

  // Quando abre, foca o input pra digitar direto.
  useEffect(() => {
    if (open) {
      // Pequeno timeout pro popover montar antes do focus.
      const h = setTimeout(() => inputRef.current?.focus(), 30);
      return () => clearTimeout(h);
    }
    setQuery("");
  }, [open]);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            type="button"
            variant="outline"
            role="combobox"
            aria-expanded={open}
            className="w-full justify-between font-normal"
          />
        }
      >
        <span className={cn(!selected && "text-muted-foreground")}>
          {selected?.label ?? "Selecione…"}
        </span>
        <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-[var(--anchor-width)] min-w-[320px] p-0"
      >
        <div className="relative border-b">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar marketplace ou conta…"
            className="w-full bg-transparent py-2 pl-8 pr-2 text-sm outline-none placeholder:text-muted-foreground"
          />
        </div>
        <div className="max-h-72 overflow-y-auto py-1">
          {totalFiltered === 0 ? (
            <div className="px-3 py-4 text-center text-xs text-muted-foreground">
              Nenhuma conta encontrada.
            </div>
          ) : (
            [...filtered.entries()].map(([marketplace, entries]) => (
              <div key={marketplace} className="pb-1">
                <div className="px-3 pb-1 pt-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                  {marketplace.replace("_", " ")}
                </div>
                <ul>
                  {entries.map(({ idx, scope }) => {
                    const isSelected = idx === selectedIdx;
                    const isAll = scope.accountId === null;
                    // Mostra só o "sufixo" depois do marketplace pra não
                    // repetir o header em cada linha.
                    const trailing = scope.label.replace(/^.*?— /, "");
                    return (
                      <li key={scopeKey(scope)}>
                        <button
                          type="button"
                          onClick={() => {
                            onSelect(idx);
                            setOpen(false);
                          }}
                          className={cn(
                            "flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm hover:bg-muted",
                            isSelected && "bg-muted/60 font-medium",
                          )}
                        >
                          <Check
                            className={cn(
                              "h-3.5 w-3.5",
                              isSelected ? "opacity-100" : "opacity-0",
                            )}
                          />
                          <span className="flex-1 truncate">{trailing}</span>
                          {isAll && (
                            <span className="rounded-full border border-border bg-muted px-1.5 py-0.5 text-[9px] uppercase text-muted-foreground">
                              default
                            </span>
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function FieldGroup({
  label,
  isAllScope,
  override,
  onOverrideChange,
  defaultValue,
  children,
}: {
  label: string;
  isAllScope: boolean;
  override: boolean;
  onOverrideChange: (v: boolean) => void;
  defaultValue: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1">
      <Label className="text-xs">{label}</Label>
      {children}
      {!isAllScope && (
        <div className="flex items-center gap-2 pt-1">
          <Checkbox
            id={`override-${label}`}
            checked={override}
            onCheckedChange={(v) => onOverrideChange(v === true)}
          />
          <Label
            htmlFor={`override-${label}`}
            className="cursor-pointer text-[11px] font-normal text-muted-foreground"
          >
            Diferente de &ldquo;Todas as contas&rdquo;
            {!override && defaultValue && (
              <span className="ml-1 italic">
                (herdado: &ldquo;{defaultValue.slice(0, 40)}
                {defaultValue.length > 40 ? "…" : ""}&rdquo;)
              </span>
            )}
          </Label>
        </div>
      )}
    </div>
  );
}
