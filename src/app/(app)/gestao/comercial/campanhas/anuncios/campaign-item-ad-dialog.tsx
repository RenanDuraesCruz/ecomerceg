"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
  listingTypeId: "gold_special" | "gold_pro" | null;
  listingTypeOverride: boolean;
  shippingJson: string | null;
  shippingOverride: boolean;
  videoId: string | null;
  videoOverride: boolean;
  picturesJson: string | null;
  picturesOverride: boolean;
  salePrice: number | null;
  salePriceOverride: boolean;
  promoPrice: number | null;
  promoPriceOverride: boolean;
  taxPercent: number | null;
  taxPercentOverride: boolean;
  warrantyType: string | null;
  warrantyTypeOverride: boolean;
  warrantyTimeValue: number | null;
  warrantyTimeUnit: string | null;
  warrantyTimeOverride: boolean;
  mlExternalItemId: string | null;
  mlPermalink: string | null;
  mlPublishedAt: string | null;
  mlStatus: string | null;
  mlLastError: string | null;
};

type Picture = { id: string; url: string | null; secureUrl: string | null };

function parsePictures(json: string | null): Picture[] {
  if (!json) return [];
  try {
    const arr = JSON.parse(json) as unknown;
    if (!Array.isArray(arr)) return [];
    return arr
      .filter((p): p is Picture => Boolean(p && typeof p === "object" && "id" in p))
      .slice(0, MAX_PICTURES);
  } catch {
    return [];
  }
}

const MAX_PICTURES = 10;

// Opções de garantia do ML (sale_terms WARRANTY_TYPE pra MLB). value_ids
// fixos da plataforma — confirmados em /categories/MLB269775/sale_terms.
const WARRANTY_TYPE_OPTIONS = [
  { id: "2230279", name: "Garantia de fábrica" },
  { id: "2230280", name: "Garantia do vendedor" },
  { id: "6150835", name: "Sem garantia" },
] as const;
const WARRANTY_TYPE_LABELS: Record<string, string> = Object.fromEntries(
  WARRANTY_TYPE_OPTIONS.map((o) => [o.id, o.name]),
);

// Aceita "12,34" (BR) ou "12.34" (US). Retorna null em vazio/inválido.
function parseDecimal(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const normalized = trimmed.replace(/\./g, "").replace(",", ".");
  const n = Number(normalized);
  return Number.isFinite(n) ? n : null;
}

// Formato BR pra exibição em inputs decimais — preserva 2 casas e usa vírgula.
function formatDecimalBR(n: number | null | undefined, decimals = 2): string {
  if (n == null || !Number.isFinite(n)) return "";
  return n.toFixed(decimals).replace(".", ",");
}

function formatBRL(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return "—";
  return n.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

// Display de uma foto. Sempre constrói a URL canônica da CDN ML a partir do
// id (`https://http2.mlstatic.com/D_<id>-O.jpg`) — mais robusto que confiar
// nos campos `url`/`secureUrl` da resposta porque:
//  - via upload de arquivo, ML às vezes devolve `null` em ambos
//  - via URL, ML devolve um placeholder de "processing-image" enquanto
//    ainda está baixando a imagem upstream
// A URL canônica passa a servir em poucos segundos. Se a foto demorar a
// processar, o `<img>` mostra quebrada por um instante e recarrega ao
// abrir o dialog de novo.
function pictureDisplayUrl(p: Picture): string {
  return `https://http2.mlstatic.com/D_${p.id}-O.jpg`;
}

type Condition = "new" | "used";
type ListingTypeId = "gold_special" | "gold_pro";

type ShippingData = {
  flex: boolean;
  freeShipping: boolean;
  localPickUp: boolean;
};

function parseShipping(json: string | null): ShippingData {
  if (!json) return { flex: false, freeShipping: false, localPickUp: false };
  try {
    const p = JSON.parse(json) as Partial<ShippingData>;
    return {
      flex: Boolean(p?.flex),
      freeShipping: Boolean(p?.freeShipping),
      localPickUp: Boolean(p?.localPickUp),
    };
  } catch {
    return { flex: false, freeShipping: false, localPickUp: false };
  }
}

function shippingHasAny(s: ShippingData) {
  return s.flex || s.freeShipping || s.localPickUp;
}

// Extrai id do YouTube. Aceita id puro (11 chars), URL `youtube.com/watch?v=`
// ou `youtu.be/`. Retorna null se não casar.
function extractYoutubeId(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^[A-Za-z0-9_-]{11}$/.test(trimmed)) return trimmed;
  const m = trimmed.match(
    /(?:youtube\.com\/(?:watch\?v=|embed\/|v\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/,
  );
  return m?.[1] ?? null;
}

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
  relevance: number;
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
  item: {
    id: string;
    sku: string;
    salePrice: number;
    promoPrice: number | null;
  };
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
  // Limite de chars do título per categoria (ML retorna em /categories/{id}.settings.max_title_length).
  // Default 60 (padrão MLB). Shopee no futuro vai ter outro endpoint/limite.
  const [maxTitleLength, setMaxTitleLength] = useState(60);
  const [packaging, setPackaging] = useState<PackagingData>({
    hasFactoryBox: null,
  });
  const [packagingOverride, setPackagingOverride] = useState(false);
  const [conditionValue, setConditionValue] = useState<Condition | null>(null);
  const [conditionOverride, setConditionOverride] = useState(false);
  const [listingTypeIdValue, setListingTypeIdValue] =
    useState<ListingTypeId | null>(null);
  const [listingTypeOverride, setListingTypeOverride] = useState(false);
  const [listingTypes, setListingTypes] = useState<
    { id: string; name: string }[]
  >([]);
  const [shipping, setShipping] = useState<ShippingData>({
    flex: false,
    freeShipping: false,
    localPickUp: false,
  });
  const [shippingOverride, setShippingOverride] = useState(false);
  const [videoIdValue, setVideoIdValue] = useState<string | null>(null);
  const [videoInputRaw, setVideoInputRaw] = useState("");
  const [videoOverride, setVideoOverride] = useState(false);
  const [pictures, setPictures] = useState<Picture[]>([]);
  const [picturesOverride, setPicturesOverride] = useState(false);
  const [itemMeta, setItemMeta] = useState<{
    sku: string;
    salePrice: number;
    promoPrice: number | null;
  } | null>(null);
  const [salePriceValue, setSalePriceValue] = useState<string>("");
  const [salePriceOverride, setSalePriceOverride] = useState(false);
  const [taxPercentValue, setTaxPercentValue] = useState<string>("");
  const [taxPercentOverride, setTaxPercentOverride] = useState(false);
  const [warrantyType, setWarrantyType] = useState<string>("2230279"); // default: Garantia de fábrica
  const [warrantyTypeOverride, setWarrantyTypeOverride] = useState(false);
  const [warrantyTimeValueStr, setWarrantyTimeValueStr] = useState<string>("12");
  const [warrantyTimeUnit, setWarrantyTimeUnit] = useState<string>("meses");
  const [warrantyTimeOverride, setWarrantyTimeOverride] = useState(false);

  const currentScope = scopes[scopeIdx];
  const isAllScope = currentScope?.accountId === null;
  const defaultAd = useMemo(
    () => (currentScope ? defaultAdFor(currentScope.marketplace, ads) : undefined),
    [currentScope, ads],
  );
  // Row da conta específica (não a default "Todas"). Carrega status de
  // publicação real (mlExternalItemId, mlLastError, etc.).
  const accountAd = useMemo(
    () => (currentScope ? findAd(ads, currentScope) : undefined),
    [currentScope, ads],
  );
  const [publishing, setPublishing] = useState(false);
  const [targetsDialogOpen, setTargetsDialogOpen] = useState(false);
  // Resultado por accountId quando um multi-publish está rodando — usado pra
  // mostrar progress inline ("✅ Conta A" / "⏳ Conta B…" / "❌ Conta C: …").
  const [publishProgress, setPublishProgress] = useState<
    Record<string, "pending" | "running" | "ok" | "error"> | null
  >(null);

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
        setItemMeta({
          sku: json.item.sku,
          salePrice: json.item.salePrice,
          promoPrice: json.item.promoPrice,
        });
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
    setListingTypeIdValue(row?.listingTypeId ?? null);
    setListingTypeOverride(row?.listingTypeOverride ?? false);
    setShipping(parseShipping(row?.shippingJson ?? null));
    setShippingOverride(row?.shippingOverride ?? false);
    setVideoIdValue(row?.videoId ?? null);
    setVideoInputRaw(row?.videoId ?? "");
    setVideoOverride(row?.videoOverride ?? false);
    setPictures(parsePictures(row?.picturesJson ?? null));
    setPicturesOverride(row?.picturesOverride ?? false);
    setSalePriceValue(formatDecimalBR(row?.salePrice));
    setSalePriceOverride(row?.salePriceOverride ?? false);
    setTaxPercentValue(row?.taxPercent != null ? String(row.taxPercent) : "");
    setTaxPercentOverride(row?.taxPercentOverride ?? false);
    setWarrantyType(row?.warrantyType ?? "2230279");
    setWarrantyTypeOverride(row?.warrantyTypeOverride ?? false);
    setWarrantyTimeValueStr(
      row?.warrantyTimeValue != null ? String(row.warrantyTimeValue) : "12",
    );
    setWarrantyTimeUnit(row?.warrantyTimeUnit ?? "meses");
    setWarrantyTimeOverride(row?.warrantyTimeOverride ?? false);
  }, [scopeIdx, currentScope, ads]);

  async function publishOnce(accountId: string) {
    if (!item) return { ok: false as const, error: "no item" };
    try {
      const res = await fetch(
        `/api/campaigns/${campaignId}/items/${item.id}/publish`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ accountId }),
        },
      );
      const json = (await res.json()) as
        | { id: string; permalink: string | null; status: string }
        | {
            error: string;
            issues?: { field: string; message: string }[];
            causes?: { code?: string; message?: string }[];
          };
      if (!res.ok) {
        let msg: string;
        if ("issues" in json && json.issues && json.issues.length > 0) {
          msg = json.issues.map((i) => i.message).join("; ");
        } else if ("causes" in json && json.causes && json.causes.length > 0) {
          msg = `${(json as { error: string }).error} — ${json.causes
            .map((c) => c.message ?? c.code)
            .filter(Boolean)
            .join("; ")}`;
        } else {
          msg = (json as { error: string }).error ?? "Falha";
        }
        return { ok: false as const, error: msg };
      }
      return { ok: true as const, id: (json as { id: string }).id };
    } catch (err) {
      return {
        ok: false as const,
        error: err instanceof Error ? err.message : "Erro de rede",
      };
    }
  }

  async function runMultiPublish(accountIds: string[]) {
    if (accountIds.length === 0) return;
    setPublishing(true);
    const initial: Record<string, "pending" | "running" | "ok" | "error"> = {};
    for (const id of accountIds) initial[id] = "pending";
    setPublishProgress(initial);
    let okCount = 0;
    let errCount = 0;
    // Sequencial pra evitar rate-limit do app ML.
    for (const aid of accountIds) {
      setPublishProgress((prev) => ({ ...(prev ?? {}), [aid]: "running" }));
      const result = await publishOnce(aid);
      setPublishProgress((prev) => ({
        ...(prev ?? {}),
        [aid]: result.ok ? "ok" : "error",
      }));
      if (result.ok) okCount += 1;
      else errCount += 1;
    }
    await refetchAds();
    setPublishing(false);
    if (errCount === 0) {
      toast.success(`${okCount} anúncio${okCount > 1 ? "s" : ""} publicado${okCount > 1 ? "s" : ""}.`);
    } else if (okCount === 0) {
      toast.error(`Falha em todas as ${errCount} contas. Veja detalhes no banner.`);
    } else {
      toast.warning(`${okCount} ok / ${errCount} com erro.`);
    }
    // Limpa o progress após 3s pra UI relaxar.
    setTimeout(() => setPublishProgress(null), 3000);
  }

  async function refetchAds() {
    if (!item) return;
    try {
      const res = await fetch(
        `/api/campaigns/${campaignId}/items/${item.id}/ads`,
      );
      const json = (await res.json()) as ApiResponse | { error: string };
      if (res.ok && "ads" in json) {
        setAds(json.ads);
      }
    } catch {
      // engole — usuário pode recarregar
    }
  }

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
            listingTypeId: listingTypeIdValue,
            listingTypeOverride: isAllScope ? true : listingTypeOverride,
            shippingJson: shippingHasAny(shipping)
              ? JSON.stringify(shipping)
              : null,
            shippingOverride: isAllScope ? true : shippingOverride,
            videoId: videoIdValue,
            videoOverride: isAllScope ? true : videoOverride,
            picturesJson:
              pictures.length > 0 ? JSON.stringify(pictures) : null,
            picturesOverride: isAllScope ? true : picturesOverride,
            salePrice: parseDecimal(salePriceValue),
            salePriceOverride: isAllScope ? true : salePriceOverride,
            taxPercent: parseDecimal(taxPercentValue),
            taxPercentOverride: isAllScope ? true : taxPercentOverride,
            warrantyType: warrantyType || null,
            warrantyTypeOverride: isAllScope ? true : warrantyTypeOverride,
            warrantyTimeValue: warrantyTimeValueStr
              ? parseInt(warrantyTimeValueStr, 10) || null
              : null,
            warrantyTimeUnit: warrantyTimeUnit || null,
            warrantyTimeOverride: isAllScope ? true : warrantyTimeOverride,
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
  const effectiveListingTypeId: ListingTypeId | null =
    isAllScope || listingTypeOverride
      ? listingTypeIdValue
      : (defaultAd?.listingTypeId ?? null);
  const listingTypeFieldEnabled = isAllScope || listingTypeOverride;
  const effectiveShipping = useMemo<ShippingData>(
    () =>
      isAllScope || shippingOverride
        ? shipping
        : parseShipping(defaultAd?.shippingJson ?? null),
    [isAllScope, shippingOverride, shipping, defaultAd?.shippingJson],
  );
  const shippingFieldEnabled = isAllScope || shippingOverride;
  const effectiveWarrantyType =
    isAllScope || warrantyTypeOverride
      ? warrantyType
      : (defaultAd?.warrantyType ?? "2230279");
  const warrantyTypeFieldEnabled = isAllScope || warrantyTypeOverride;
  const effectiveWarrantyTimeValue =
    isAllScope || warrantyTimeOverride
      ? warrantyTimeValueStr
      : (defaultAd?.warrantyTimeValue != null
          ? String(defaultAd.warrantyTimeValue)
          : "12");
  const effectiveWarrantyTimeUnit =
    isAllScope || warrantyTimeOverride
      ? warrantyTimeUnit
      : (defaultAd?.warrantyTimeUnit ?? "meses");
  const warrantyTimeFieldEnabled = isAllScope || warrantyTimeOverride;
  const effectiveVideoId =
    isAllScope || videoOverride ? videoIdValue : (defaultAd?.videoId ?? null);
  const videoFieldEnabled = isAllScope || videoOverride;
  const effectivePictures = useMemo<Picture[]>(
    () =>
      isAllScope || picturesOverride
        ? pictures
        : parsePictures(defaultAd?.picturesJson ?? null),
    [isAllScope, picturesOverride, pictures, defaultAd?.picturesJson],
  );
  const picturesFieldEnabled = isAllScope || picturesOverride;
  // Preço efetivo: override do scope > default da row "Todas" > legado do
  // CampaignItem. Resolução também aplicada no server pra publish.
  const effectiveSalePrice =
    (isAllScope || salePriceOverride
      ? parseDecimal(salePriceValue)
      : (defaultAd?.salePrice ?? null)) ??
    itemMeta?.salePrice ??
    null;
  const effectiveTaxPercent =
    (isAllScope || taxPercentOverride
      ? parseDecimal(taxPercentValue)
      : (defaultAd?.taxPercent ?? null)) ?? null;
  // Preço final = salePrice. Coluna promoPrice mantida no schema pra uso
  // futuro (promoções), mas não influencia a publicação hoje.
  const effectiveFinalPrice = effectiveSalePrice;
  const salePriceFieldEnabled = isAllScope || salePriceOverride;
  const taxPercentFieldEnabled = isAllScope || taxPercentOverride;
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

  // Busca settings da categoria (max_title_length, etc.) quando categoryId muda.
  // Pra Shopee no futuro: trocar pra endpoint Shopee equivalente baseado em
  // currentScope.marketplace.
  useEffect(() => {
    if (!isMercadoLivre || !effectiveCategoryId) {
      setMaxTitleLength(60);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(
          `/api/integrations/mercadolivre/categories/${encodeURIComponent(effectiveCategoryId)}`,
        );
        const json = (await res.json()) as { maxTitleLength?: number | null };
        if (cancelled) return;
        if (res.ok && typeof json.maxTitleLength === "number" && json.maxTitleLength > 0) {
          setMaxTitleLength(json.maxTitleLength);
        } else {
          setMaxTitleLength(60);
        }
      } catch {
        if (!cancelled) setMaxTitleLength(60);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [effectiveCategoryId, isMercadoLivre]);

  // Listing types do ML. Carrega uma vez por sessão de dialog (não muda).
  useEffect(() => {
    if (!isMercadoLivre || listingTypes.length > 0) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/integrations/mercadolivre/listing-types`);
        const json = (await res.json()) as
          | { items: { id: string; name: string }[] }
          | { error: string };
        if (cancelled) return;
        if (res.ok && "items" in json) {
          setListingTypes(json.items);
        }
      } catch {
        // engole — fallback é ter array vazio, UI mostra placeholder
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isMercadoLivre, listingTypes.length]);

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

            {!isAllScope && (
              <PublishStatusBanner
                ad={accountAd ?? null}
              />
            )}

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

            <FieldGroup
              label="Título"
              isAllScope={isAllScope}
              override={titleOverride}
              onOverrideChange={setTitleOverride}
              defaultValue={defaultAd?.title ?? ""}
            >
              <div className="relative">
                <Input
                  value={effectiveTitle}
                  onChange={(e) => setTitleValue(e.target.value)}
                  disabled={!isAllScope && !titleOverride}
                  placeholder="Ex.: Acabamento C40 preto..."
                  maxLength={maxTitleLength}
                  className="pr-14"
                />
                <span
                  className={cn(
                    "pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 font-mono text-[10px] tabular-nums",
                    effectiveTitle.length >= maxTitleLength
                      ? "text-destructive"
                      : effectiveTitle.length >= maxTitleLength - 5
                        ? "text-amber-600 dark:text-amber-400"
                        : "text-muted-foreground",
                  )}
                >
                  {effectiveTitle.length}/{maxTitleLength}
                </span>
              </div>
            </FieldGroup>

            {isMercadoLivre && (
              <FieldGroup
                label="Fotos"
                isAllScope={isAllScope}
                override={picturesOverride}
                onOverrideChange={setPicturesOverride}
                defaultValue={
                  (defaultAd?.picturesJson
                    ? parsePictures(defaultAd.picturesJson).length
                    : 0) > 0
                    ? `${parsePictures(defaultAd?.picturesJson ?? null).length} fotos`
                    : ""
                }
              >
                <PhotosForm
                  pictures={effectivePictures}
                  disabled={!picturesFieldEnabled}
                  onChange={setPictures}
                  accountId={currentScope?.accountId ?? null}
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

            {isMercadoLivre && effectiveCategoryId && (
              <FieldGroup
                label="Ficha técnica"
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
                label="Tipo de anúncio"
                isAllScope={isAllScope}
                override={listingTypeOverride}
                onOverrideChange={setListingTypeOverride}
                defaultValue={
                  defaultAd?.listingTypeId === "gold_pro"
                    ? "Premium"
                    : defaultAd?.listingTypeId === "gold_special"
                      ? "Clássico"
                      : ""
                }
              >
                {listingTypes.length === 0 ? (
                  <p className="text-[11px] text-muted-foreground">
                    Carregando opções…
                  </p>
                ) : (
                  <div className="flex gap-2">
                    {listingTypes.map((lt) => (
                      <RadioPill
                        key={lt.id}
                        label={lt.name}
                        selected={effectiveListingTypeId === lt.id}
                        disabled={!listingTypeFieldEnabled}
                        onClick={() =>
                          setListingTypeIdValue(lt.id as ListingTypeId)
                        }
                      />
                    ))}
                  </div>
                )}
                <p className="pt-1 text-[10px] text-muted-foreground">
                  Premium tem mais exposição mas taxa maior. Clássico é o
                  padrão pra a maioria dos anúncios.
                </p>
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
                label="Envio"
                isAllScope={isAllScope}
                override={shippingOverride}
                onOverrideChange={setShippingOverride}
                defaultValue={
                  defaultAd?.shippingJson
                    ? shippingSummary(parseShipping(defaultAd.shippingJson))
                    : ""
                }
              >
                <ShippingForm
                  value={effectiveShipping}
                  disabled={!shippingFieldEnabled}
                  onChange={setShipping}
                />
              </FieldGroup>
            )}

            {isMercadoLivre && (
              <FieldGroup
                label="Garantia (tipo)"
                isAllScope={isAllScope}
                override={warrantyTypeOverride}
                onOverrideChange={setWarrantyTypeOverride}
                defaultValue={
                  defaultAd?.warrantyType
                    ? WARRANTY_TYPE_LABELS[defaultAd.warrantyType] ?? defaultAd.warrantyType
                    : ""
                }
              >
                <select
                  value={effectiveWarrantyType ?? ""}
                  onChange={(e) => setWarrantyType(e.target.value)}
                  disabled={!warrantyTypeFieldEnabled}
                  className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
                >
                  {WARRANTY_TYPE_OPTIONS.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name}
                    </option>
                  ))}
                </select>
              </FieldGroup>
            )}

            {isMercadoLivre && effectiveWarrantyType !== "6150835" && (
              <FieldGroup
                label="Garantia (prazo)"
                isAllScope={isAllScope}
                override={warrantyTimeOverride}
                onOverrideChange={setWarrantyTimeOverride}
                defaultValue={
                  defaultAd?.warrantyTimeValue != null
                    ? `${defaultAd.warrantyTimeValue} ${defaultAd.warrantyTimeUnit ?? "meses"}`
                    : ""
                }
              >
                <div className="flex gap-2">
                  <Input
                    type="number"
                    min={0}
                    value={effectiveWarrantyTimeValue ?? ""}
                    onChange={(e) => setWarrantyTimeValueStr(e.target.value)}
                    disabled={!warrantyTimeFieldEnabled}
                    placeholder="12"
                    className="w-24"
                  />
                  <select
                    value={effectiveWarrantyTimeUnit ?? "meses"}
                    onChange={(e) => setWarrantyTimeUnit(e.target.value)}
                    disabled={!warrantyTimeFieldEnabled}
                    className="h-9 flex-1 rounded-md border border-input bg-background px-2 text-sm"
                  >
                    <option value="dias">dias</option>
                    <option value="meses">meses</option>
                    <option value="anos">anos</option>
                  </select>
                </div>
              </FieldGroup>
            )}

            {isMercadoLivre && (
              <FieldGroup
                label="Vídeo (YouTube)"
                isAllScope={isAllScope}
                override={videoOverride}
                onOverrideChange={setVideoOverride}
                defaultValue={defaultAd?.videoId ?? ""}
              >
                <VideoInput
                  raw={videoInputRaw}
                  effectiveId={effectiveVideoId}
                  disabled={!videoFieldEnabled}
                  onRawChange={(v) => {
                    setVideoInputRaw(v);
                    const id = extractYoutubeId(v);
                    setVideoIdValue(id);
                  }}
                />
              </FieldGroup>
            )}

            {isMercadoLivre && !isAllScope && item && (
              <ClipUploadSection
                campaignId={campaignId}
                itemId={item.id}
                accountId={currentScope!.accountId!}
                mlExternalItemId={accountAd?.mlExternalItemId ?? null}
              />
            )}

            <div className="space-y-2">
              <Label className="text-xs">Preço</Label>
              <PriceCalculator
                sku={itemMeta?.sku ?? ""}
                salePrice={effectiveFinalPrice}
                categoryId={effectiveCategoryId}
                listingTypeId={effectiveListingTypeId}
                packaging={effectivePackaging}
                freeShipping={effectiveShipping.freeShipping}
                condition={effectiveCondition}
                taxPercent={effectiveTaxPercent}
                onTaxPercentChange={(v) => setTaxPercentValue(v)}
                taxFieldEnabled={taxPercentFieldEnabled}
              />
            </div>

            <FieldGroup
              label="Preço de venda *"
              isAllScope={isAllScope}
              override={salePriceOverride}
              onOverrideChange={setSalePriceOverride}
              defaultValue={
                defaultAd?.salePrice != null
                  ? formatBRL(defaultAd.salePrice)
                  : ""
              }
            >
              <Input
                type="text"
                inputMode="decimal"
                value={
                  salePriceFieldEnabled
                    ? salePriceValue
                    : (defaultAd?.salePrice != null
                        ? String(defaultAd.salePrice)
                        : (itemMeta?.salePrice != null
                            ? String(itemMeta.salePrice)
                            : ""))
                }
                onChange={(e) => setSalePriceValue(e.target.value)}
                disabled={!salePriceFieldEnabled}
                placeholder="0,00"
              />
            </FieldGroup>
          </div>
        )}
        </div>

        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>Fechar</DialogClose>
          <Button
            variant="outline"
            onClick={() => setTargetsDialogOpen(true)}
            disabled={loading || saving || publishing || scopes.length === 0}
            title="Escolher contas/marketplaces pra publicar"
          >
            {publishing && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {publishing ? "Publicando…" : "Publicar"}
          </Button>
          <Button
            onClick={onSave}
            disabled={loading || saving || publishing || scopes.length === 0}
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

      <PublishTargetsDialog
        open={targetsDialogOpen}
        onOpenChange={setTargetsDialogOpen}
        scopes={scopes}
        ads={ads}
        progress={publishProgress}
        onConfirm={(accountIds) => {
          setTargetsDialogOpen(false);
          void runMultiPublish(accountIds);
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
        Esta categoria não tem características.
      </p>
    );
  }
  const requiredDefs = defs.filter((d) => d.required);
  const optionalDefs = defs
    .filter((d) => !d.required)
    .sort((a, b) => {
      if (a.relevance !== b.relevance) return a.relevance - b.relevance;
      return a.name.localeCompare(b.name, "pt-BR");
    });
  const optionalFilled = optionalDefs.filter((d) => {
    const v = values[d.id];
    return Boolean(v?.value_id || v?.value_name);
  }).length;

  return (
    <div className="space-y-3 rounded-md border bg-muted/10 p-3">
      {requiredDefs.length > 0 && (
        <div className="space-y-3">
          {requiredDefs.map((def) => (
            <AttrField
              key={def.id}
              def={def}
              current={values[def.id]}
              disabled={disabled}
              onChange={onChange}
            />
          ))}
        </div>
      )}
      {optionalDefs.length > 0 && (
        <details className="group [&_summary::-webkit-details-marker]:hidden">
          <summary className="flex cursor-pointer items-center justify-between rounded border bg-background/50 px-2 py-1.5 text-[11px] font-medium text-foreground/80 hover:bg-background">
            <span>
              Mostrar mais características{" "}
              <span className="text-muted-foreground">
                ({optionalDefs.length}
                {optionalFilled > 0 && ` · ${optionalFilled} preenchidas`})
              </span>
            </span>
            <span className="text-muted-foreground transition-transform group-open:rotate-90">
              ▸
            </span>
          </summary>
          <div className="mt-3 space-y-3">
            {optionalDefs.map((def) => (
              <AttrField
                key={def.id}
                def={def}
                current={values[def.id]}
                disabled={disabled}
                onChange={onChange}
              />
            ))}
          </div>
        </details>
      )}
    </div>
  );
}

function AttrField({
  def,
  current,
  disabled,
  onChange,
}: {
  def: MlAttribute;
  current: { value_name?: string; value_id?: string } | undefined;
  disabled: boolean;
  onChange: (
    attrId: string,
    v: { value_name?: string; value_id?: string } | null,
  ) => void;
}) {
  // "Não se aplica" no ML é representado por value_id "-1" (e value_name null).
  // Só liberado pra atributos opcionais — required precisa ter valor real.
  const notApplicable = current?.value_id === "-1";
  return (
    <div className="space-y-1">
      <Label className="flex items-center justify-between gap-1 text-[11px]">
        <span className="flex items-center gap-1">
          <span className="font-medium">{def.name}</span>
          {def.required && (
            <span className="text-[9px] uppercase text-destructive">
              obrigatório
            </span>
          )}
        </span>
        {!def.required && !disabled && (
          <label className="flex cursor-pointer items-center gap-1 text-[10px] font-normal text-muted-foreground hover:text-foreground">
            <Checkbox
              checked={notApplicable}
              onCheckedChange={(checked) =>
                onChange(
                  def.id,
                  checked === true ? { value_id: "-1" } : null,
                )
              }
              className="h-3 w-3"
            />
            não se aplica
          </label>
        )}
      </Label>
      {notApplicable ? (
        <div className="flex h-9 items-center rounded-md border border-dashed bg-muted/30 px-3 text-[11px] italic text-muted-foreground">
          Não se aplica a este produto
        </div>
      ) : def.valueType === "list" ? (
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
          onChange={(v) => onChange(def.id, v ? { value_name: v } : null)}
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
      {def.hint && !notApplicable && (
        <p className="text-[10px] text-muted-foreground">{def.hint}</p>
      )}
    </div>
  );
}

function ShippingForm({
  value,
  disabled,
  onChange,
}: {
  value: ShippingData;
  disabled: boolean;
  onChange: (next: ShippingData) => void;
}) {
  function toggle(field: keyof ShippingData) {
    onChange({ ...value, [field]: !value[field] });
  }
  return (
    <div className="space-y-2 rounded-md border bg-muted/10 p-3">
      <ShippingToggle
        label="Mercado Envios Flex"
        hint="Entrega no mesmo dia em regiões habilitadas. Aumenta visibilidade."
        checked={value.flex}
        disabled={disabled}
        onChange={() => toggle("flex")}
      />
      <ShippingToggle
        label="Frete grátis"
        hint="Você assume o custo do frete. Pode aumentar conversão."
        checked={value.freeShipping}
        disabled={disabled}
        onChange={() => toggle("freeShipping")}
      />
      <ShippingToggle
        label="Retirada no local"
        hint="Comprador pode retirar pessoalmente no seu endereço."
        checked={value.localPickUp}
        disabled={disabled}
        onChange={() => toggle("localPickUp")}
      />
      <p className="pt-1 text-[10px] italic text-muted-foreground">
        As dimensões da embalagem acima são usadas pra cálculo de frete.
      </p>
    </div>
  );
}

function ShippingToggle({
  label,
  hint,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  hint: string;
  checked: boolean;
  disabled: boolean;
  onChange: () => void;
}) {
  return (
    <label
      className={cn(
        "flex cursor-pointer items-start gap-2",
        disabled && "cursor-not-allowed opacity-60",
      )}
    >
      <Checkbox
        checked={checked}
        onCheckedChange={onChange}
        disabled={disabled}
        className="mt-0.5"
      />
      <div className="flex-1">
        <div className="text-[12px] font-medium">{label}</div>
        <div className="text-[10px] text-muted-foreground">{hint}</div>
      </div>
    </label>
  );
}

function shippingSummary(s: ShippingData) {
  const parts: string[] = [];
  if (s.flex) parts.push("Flex");
  if (s.freeShipping) parts.push("Frete grátis");
  if (s.localPickUp) parts.push("Retirada");
  return parts.join(" + ");
}

// Dialog hierárquico de seleção de contas pra publicação. Estrutura:
//   [ ] Todos
//     [ ] Todos Mercado Livre   (master por marketplace)
//       [ ] Conta A — Já publicado · MLB123 ↗
//       [ ] Conta B — Não publicado
//
// Contas já publicadas mostram chip + link mas continuam selecionáveis
// (V1 não republica — o backend bloqueia com 409 se o user insistir, e
// progress mostra ✕ pra essa conta).
function PublishTargetsDialog({
  open,
  onOpenChange,
  scopes,
  ads,
  progress,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  scopes: Scope[];
  ads: AdRow[];
  progress: Record<string, "pending" | "running" | "ok" | "error"> | null;
  onConfirm: (accountIds: string[]) => void;
}) {
  // Apenas scopes com accountId (rows "Todas" não publicam).
  const accountScopes = useMemo(
    () => scopes.filter((s) => s.accountId !== null),
    [scopes],
  );
  const groups = useMemo(() => {
    const m = new Map<string, Scope[]>();
    for (const s of accountScopes) {
      if (!m.has(s.marketplace)) m.set(s.marketplace, []);
      m.get(s.marketplace)!.push(s);
    }
    return m;
  }, [accountScopes]);

  const [selected, setSelected] = useState<Set<string>>(new Set());
  // Reset quando dialog reabre.
  useEffect(() => {
    if (open) setSelected(new Set());
  }, [open]);

  function findAdForScope(s: Scope) {
    return ads.find(
      (a) => a.marketplace === s.marketplace && a.accountId === s.accountId,
    );
  }

  function toggleAccount(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }
  function toggleMarketplace(marketplace: string) {
    const ids = (groups.get(marketplace) ?? [])
      .map((s) => s.accountId!)
      .filter(Boolean);
    setSelected((prev) => {
      const allSelected = ids.every((id) => prev.has(id));
      const next = new Set(prev);
      for (const id of ids) {
        if (allSelected) next.delete(id);
        else next.add(id);
      }
      return next;
    });
  }
  function toggleAll() {
    const allIds = accountScopes.map((s) => s.accountId!).filter(Boolean);
    const allSelected = allIds.every((id) => selected.has(id));
    setSelected(allSelected ? new Set() : new Set(allIds));
  }

  const allSelected =
    accountScopes.length > 0 &&
    accountScopes.every((s) => selected.has(s.accountId!));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[520px]">
        <DialogHeader>
          <DialogTitle>Publicar em quais contas?</DialogTitle>
          <DialogDescription>
            Cada conta vira um anúncio separado. Já publicados aparecem com
            link.
          </DialogDescription>
        </DialogHeader>
        <div className="max-h-[60vh] space-y-2 overflow-y-auto">
          {accountScopes.length === 0 ? (
            <p className="rounded-md border border-dashed p-4 text-center text-xs text-muted-foreground">
              Nenhuma conta de marketplace conectada. Vá em /integracoes.
            </p>
          ) : (
            <>
              <label className="flex cursor-pointer items-center gap-2 rounded border bg-muted/30 px-3 py-2 text-sm font-medium">
                <Checkbox checked={allSelected} onCheckedChange={toggleAll} />
                Todos ({accountScopes.length} contas)
              </label>
              {[...groups.entries()].map(([marketplace, mpScopes]) => {
                const ids = mpScopes.map((s) => s.accountId!).filter(Boolean);
                const mpAllSelected =
                  ids.length > 0 && ids.every((id) => selected.has(id));
                return (
                  <div key={marketplace} className="space-y-1">
                    <label className="flex cursor-pointer items-center gap-2 rounded px-3 py-1.5 text-sm font-medium hover:bg-muted/50">
                      <Checkbox
                        checked={mpAllSelected}
                        onCheckedChange={() => toggleMarketplace(marketplace)}
                      />
                      Todos {marketplace.replace("_", " ")} ({ids.length})
                    </label>
                    <ul className="space-y-0.5 pl-6">
                      {mpScopes.map((s) => {
                        const ad = findAdForScope(s);
                        const published = Boolean(ad?.mlExternalItemId);
                        const error = !published && ad?.mlLastError;
                        const status = s.accountId
                          ? (progress?.[s.accountId] ?? null)
                          : null;
                        // Label sem o prefixo do marketplace.
                        const label = s.label.replace(/^.*?— /, "");
                        return (
                          <li key={s.accountId}>
                            <label className="flex cursor-pointer items-center gap-2 rounded px-3 py-1.5 text-xs hover:bg-muted/50">
                              <Checkbox
                                checked={selected.has(s.accountId!)}
                                onCheckedChange={() =>
                                  toggleAccount(s.accountId!)
                                }
                              />
                              <span className="flex-1 truncate">{label}</span>
                              {status === "running" && (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              )}
                              {status === "ok" && (
                                <span className="text-emerald-600">✓</span>
                              )}
                              {status === "error" && (
                                <span className="text-destructive">✕</span>
                              )}
                              {!status && published && ad?.mlExternalItemId && (
                                <>
                                  <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[9px] uppercase text-emerald-700 dark:text-emerald-300">
                                    Publicado
                                  </span>
                                  {ad.mlPermalink && (
                                    <a
                                      href={ad.mlPermalink}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      onClick={(e) => e.stopPropagation()}
                                      className="text-[10px] underline"
                                    >
                                      ↗
                                    </a>
                                  )}
                                </>
                              )}
                              {!status && error && (
                                <span
                                  className="rounded bg-destructive/20 px-1.5 py-0.5 text-[9px] uppercase text-destructive"
                                  title={ad?.mlLastError ?? ""}
                                >
                                  Erro
                                </span>
                              )}
                            </label>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                );
              })}
            </>
          )}
        </div>
        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>
            Cancelar
          </DialogClose>
          <Button
            onClick={() => onConfirm([...selected])}
            disabled={selected.size === 0}
          >
            Publicar em {selected.size}{" "}
            {selected.size === 1 ? "conta" : "contas"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// Calculadora de margem: custo Tiny + comissão ML + frete (se free shipping)
// + imposto manual. Margem = price - cost - commission - shipping - tax.
//
// Cada custo é fetchado quando seus inputs estão completos; "—" quando não dá.
function PriceCalculator({
  sku,
  salePrice,
  categoryId,
  listingTypeId,
  packaging,
  freeShipping,
  condition,
  taxPercent,
  onTaxPercentChange,
  taxFieldEnabled,
}: {
  sku: string;
  salePrice: number | null;
  categoryId: string | null;
  listingTypeId: "gold_special" | "gold_pro" | null;
  packaging: PackagingData;
  freeShipping: boolean;
  condition: Condition | null;
  taxPercent: number | null;
  onTaxPercentChange: (v: string) => void;
  taxFieldEnabled: boolean;
}) {
  const [cost, setCost] = useState<number | null>(null);
  const [costStatus, setCostStatus] = useState<
    "idle" | "loading" | "ok" | "missing"
  >("idle");
  const [commission, setCommission] = useState<{
    amount: number;
    percentage: number | null;
    fixedFee: number;
    variableAmount: number;
  } | null>(null);
  const [commissionLoading, setCommissionLoading] = useState(false);
  // Frete: usa `listCost` (frete cheio Brasil, sem subsídio) como custo do
  // vendedor — ML cobra esse valor mesmo quando aparenta subsidiar.
  const [shippingInfo, setShippingInfo] = useState<{
    listCost: number;
    discount: number;
    discountRate: number | null;
    discountType: string | null;
    sellerCost: number;
  } | null>(null);
  const [shippingLoading, setShippingLoading] = useState(false);

  // 1) Custo Tiny pelo SKU.
  useEffect(() => {
    if (!sku) {
      setCost(null);
      setCostStatus("idle");
      return;
    }
    let cancelled = false;
    setCostStatus("loading");
    (async () => {
      try {
        const res = await fetch(
          `/api/integrations/tiny/products?q=${encodeURIComponent(sku)}&mode=sku&limit=1`,
        );
        const json = (await res.json()) as
          | { items: { sku: string; cost: number | null }[] }
          | { error: string };
        if (cancelled) return;
        if (res.ok && "items" in json) {
          const exact = json.items.find((i) => i.sku === sku);
          if (exact?.cost != null) {
            setCost(exact.cost);
            setCostStatus("ok");
          } else {
            setCost(null);
            setCostStatus("missing");
          }
        } else {
          setCost(null);
          setCostStatus("missing");
        }
      } catch {
        if (!cancelled) {
          setCost(null);
          setCostStatus("missing");
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [sku]);

  // 2) Comissão ML — re-fetch debounced.
  useEffect(() => {
    if (
      !salePrice ||
      salePrice <= 0 ||
      !categoryId ||
      !listingTypeId
    ) {
      setCommission(null);
      return;
    }
    let cancelled = false;
    setCommissionLoading(true);
    const h = setTimeout(async () => {
      try {
        const qs = new URLSearchParams({
          price: String(salePrice),
          categoryId,
          listingTypeId,
          logisticType: "drop_off",
        });
        const res = await fetch(
          `/api/integrations/mercadolivre/listing-prices?${qs.toString()}`,
        );
        const json = (await res.json()) as
          | {
              result: {
                saleFeeAmount: number;
                saleFeePercentage: number | null;
                fixedFee: number;
                variableAmount: number;
              } | null;
            }
          | { error: string };
        if (cancelled) return;
        if (res.ok && "result" in json && json.result) {
          setCommission({
            amount: json.result.saleFeeAmount,
            percentage: json.result.saleFeePercentage,
            fixedFee: json.result.fixedFee,
            variableAmount: json.result.variableAmount,
          });
        } else {
          setCommission(null);
        }
      } catch {
        if (!cancelled) setCommission(null);
      } finally {
        if (!cancelled) setCommissionLoading(false);
      }
    }, 500);
    return () => {
      cancelled = true;
      clearTimeout(h);
    };
  }, [salePrice, categoryId, listingTypeId]);

  // 3) Frete — sempre fetcha (mesmo sem free shipping) pra mostrar
  // estimativa pro comprador. Quando freeShipping=true, sellerCost entra
  // no cálculo da margem; senão, é só informativo.
  const dimsString = useMemo(
    () => formatPackagingDimensions(packaging),
    [packaging],
  );
  useEffect(() => {
    if (
      !dimsString ||
      !salePrice ||
      salePrice <= 0 ||
      !categoryId ||
      !listingTypeId
    ) {
      setShippingInfo(null);
      return;
    }
    let cancelled = false;
    setShippingLoading(true);
    const h = setTimeout(async () => {
      try {
        const qs = new URLSearchParams({
          dimensions: dimsString,
          categoryId,
          listingTypeId,
          itemPrice: String(salePrice),
          condition: condition ?? "new",
        });
        const res = await fetch(
          `/api/integrations/mercadolivre/shipping-cost?${qs.toString()}`,
        );
        const json = (await res.json()) as
          | {
              result: {
                listCost: number;
                discount: number;
                discountRate: number | null;
                discountType: string | null;
                sellerCost: number;
              } | null;
            }
          | { error: string };
        if (cancelled) return;
        setShippingInfo(
          res.ok && "result" in json && json.result ? json.result : null,
        );
      } catch {
        if (!cancelled) setShippingInfo(null);
      } finally {
        if (!cancelled) setShippingLoading(false);
      }
    }, 500);
    return () => {
      cancelled = true;
      clearTimeout(h);
    };
  }, [dimsString, salePrice, categoryId, listingTypeId, condition]);

  const taxAmount =
    salePrice && taxPercent ? (salePrice * taxPercent) / 100 : 0;
  // Deduz `listCost` (frete cheio Brasil) mesmo quando ML mostra subsídio:
  // ML ainda cobra esse valor do vendedor de forma indireta.
  const sellerShippingCost = shippingInfo?.listCost ?? 0;
  const totalCosts =
    (cost ?? 0) + (commission?.amount ?? 0) + sellerShippingCost + taxAmount;
  const margin = salePrice != null ? salePrice - totalCosts : null;
  const marginPercent =
    margin != null && salePrice && salePrice > 0
      ? (margin / salePrice) * 100
      : null;
  const marginNegative = margin != null && margin < 0;

  return (
    <div className="space-y-1.5 rounded-md border bg-muted/10 p-3 text-[11px]">
      <CalcRow
        label={
          costStatus === "missing"
            ? "Custo do produto (sem ERP ou SKU não encontrado)"
            : "Custo do produto (ERP)"
        }
        value={costStatus === "loading" ? "…" : formatBRL(cost)}
      />
      <CalcRow
        label={
          commission?.percentage != null
            ? `Tarifa de venda (${commission.percentage.toFixed(1)}%)`
            : "Tarifa de venda"
        }
        value={
          commissionLoading
            ? "…"
            : commission
              ? formatBRL(commission.variableAmount)
              : "—"
        }
      />
      {commission && commission.fixedFee > 0 && (
        <CalcRow
          label="Custo fixo (ticket baixo)"
          value={formatBRL(commission.fixedFee)}
        />
      )}
      <ShippingRow
        freeShipping={freeShipping}
        loading={shippingLoading}
        info={shippingInfo}
      />
      <div className="flex items-center justify-between gap-2">
        <Label className="flex items-center gap-1 text-[11px]">
          Imposto
          <Input
            type="text"
            inputMode="decimal"
            value={taxPercent != null ? String(taxPercent) : ""}
            disabled={!taxFieldEnabled}
            onChange={(e) => onTaxPercentChange(e.target.value)}
            placeholder="0"
            className="h-6 w-16 text-right"
          />
          %
        </Label>
        <span className="font-mono">{formatBRL(taxAmount)}</span>
      </div>
      <div className="my-1 h-px bg-border" />
      <div
        className={cn(
          "flex items-center justify-between gap-2 font-medium",
          marginNegative && "text-destructive",
        )}
      >
        <span>Margem</span>
        <span className="font-mono">
          {formatBRL(margin)}
          {marginPercent != null && (
            <span className="ml-2 text-[10px]">
              ({marginPercent.toFixed(1)}%)
            </span>
          )}
        </span>
      </div>
    </div>
  );
}

function CalcRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-mono">{value}</span>
    </div>
  );
}

// Linha do frete: ML cobra do vendedor o `listCost` (frete cheio Brasil) em
// ambos cenários. Valor entra na margem.
function ShippingRow({
  freeShipping,
  loading,
  info,
}: {
  freeShipping: boolean;
  loading: boolean;
  info: {
    listCost: number;
    discount: number;
    discountRate: number | null;
    discountType: string | null;
    sellerCost: number;
  } | null;
}) {
  const label = freeShipping ? "Frete grátis (você paga)" : "Frete";
  return (
    <div className="flex items-start justify-between gap-2">
      <p className="flex-1 text-muted-foreground">{label}</p>
      <span className="font-mono">
        {loading ? "…" : info?.listCost != null ? formatBRL(info.listCost) : "—"}
      </span>
    </div>
  );
}

// Formato esperado pelo ML em /shipping_options: "HxLxP,Wg" (peso em gramas).
// ⚠️ EXPERIMENTAL: upload de Clip (vídeo vertical curto) pro ML.
// Doc oficial só descreve esse endpoint pra CBT items — não sabemos ainda se
// funciona com IDs MLB regulares. Se ML responder 404, exibe a mensagem.
//
// Aparece só quando o scope é uma conta específica E o anúncio já foi publicado
// (precisa do mlExternalItemId pra subir clip nele).
type ClipMl = {
  clip_relation_id?: string;
  clip_uuid?: string;
  moderation_status?: string;
  url?: string;
  thumbnail?: string;
  site_id?: string;
};

const CLIP_STATUS_LABEL: Record<string, string> = {
  UNDER_REVIEW: "Em moderação",
  PUBLISHED: "Publicado",
  REJECTED: "Rejeitado",
  TRANSCODING_REJECTED: "Falha no transcoding",
  PAUSED: "Pausado",
};

const CLIP_STATUS_CLASS: Record<string, string> = {
  UNDER_REVIEW: "border-amber-500/40 bg-amber-500/10 text-amber-900 dark:text-amber-200",
  PUBLISHED: "border-emerald-500/40 bg-emerald-500/10 text-emerald-900 dark:text-emerald-200",
  REJECTED: "border-destructive/40 bg-destructive/10 text-destructive",
  TRANSCODING_REJECTED: "border-destructive/40 bg-destructive/10 text-destructive",
  PAUSED: "border-muted-foreground/40 bg-muted text-muted-foreground",
};

function ClipUploadSection({
  campaignId,
  itemId,
  accountId,
  mlExternalItemId,
}: {
  campaignId: string;
  itemId: string;
  accountId: string;
  mlExternalItemId: string | null;
}) {
  const [clips, setClips] = useState<ClipMl[]>([]);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const load = useCallback(async () => {
    if (!mlExternalItemId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/campaigns/${campaignId}/items/${itemId}/clip?accountId=${encodeURIComponent(accountId)}`,
      );
      const json = (await res.json()) as { clips?: ClipMl[]; error?: string };
      if (!res.ok) throw new Error(json.error ?? "Falha ao listar clips");
      setClips(json.clips ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro");
    } finally {
      setLoading(false);
    }
  }, [campaignId, itemId, accountId, mlExternalItemId]);

  useEffect(() => {
    if (mlExternalItemId) load();
  }, [mlExternalItemId, load]);

  async function onUpload(file: File) {
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("accountId", accountId);
      const res = await fetch(
        `/api/campaigns/${campaignId}/items/${itemId}/clip`,
        { method: "POST", body: form },
      );
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok) throw new Error(json.error ?? `Falha (${res.status})`);
      toast.success("Clip enviado. Moderação ML pode levar 24-48h.");
      await load();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Erro";
      setError(msg);
      toast.error(msg);
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  async function onDelete(clipRelationId: string) {
    if (!window.confirm("Remover esse clip do anúncio?")) return;
    try {
      const res = await fetch(
        `/api/campaigns/${campaignId}/items/${itemId}/clip?accountId=${encodeURIComponent(accountId)}&clipRelationId=${encodeURIComponent(clipRelationId)}`,
        { method: "DELETE" },
      );
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok) throw new Error(json.error ?? `Falha (${res.status})`);
      toast.success("Clip removido.");
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro");
    }
  }

  if (!mlExternalItemId) {
    return (
      <div className="space-y-1">
        <Label className="text-xs">Clip ML (vídeo vertical)</Label>
        <div className="rounded-md border border-dashed bg-muted/30 px-3 py-2 text-[11px] text-muted-foreground">
          Publique o anúncio nesta conta primeiro pra subir um clip.
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <Label className="text-xs">
          Clip ML (vídeo vertical){" "}
          <span className="ml-1 rounded bg-amber-500/15 px-1 py-0.5 text-[9px] uppercase text-amber-700 dark:text-amber-300">
            beta
          </span>
        </Label>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={load}
          disabled={loading}
          className="h-6 px-2 text-[10px]"
        >
          {loading ? (
            <Loader2 className="h-3 w-3 animate-spin" />
          ) : (
            "Atualizar"
          )}
        </Button>
      </div>
      <p className="text-[10px] leading-relaxed text-muted-foreground">
        MP4/MOV vertical (9:16), 10–60s, ≤ 280 MB, ≥ 360×640. Moderação ML
        async (24–48h).
      </p>
      <div className="flex items-center gap-2">
        <input
          ref={fileInputRef}
          type="file"
          accept="video/mp4,video/quicktime,video/mpeg,video/x-msvideo"
          disabled={uploading}
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) onUpload(f);
          }}
          className="text-[11px] file:mr-2 file:rounded file:border file:border-border file:bg-muted file:px-2 file:py-1 file:text-[11px] file:font-medium"
        />
        {uploading && (
          <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
            <Loader2 className="h-3 w-3 animate-spin" /> enviando
          </span>
        )}
      </div>
      {error && (
        <div className="rounded border border-destructive/40 bg-destructive/5 px-2 py-1 text-[10px] text-destructive">
          {error}
        </div>
      )}
      {clips.length > 0 && (
        <ul className="space-y-1">
          {clips.map((clip, i) => {
            const status = clip.moderation_status ?? "UNDER_REVIEW";
            return (
              <li
                key={clip.clip_relation_id ?? clip.clip_uuid ?? i}
                className="flex items-center justify-between gap-2 rounded border px-2 py-1.5 text-[11px]"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span
                      className={cn(
                        "rounded border px-1.5 py-0.5 text-[9px] font-medium uppercase",
                        CLIP_STATUS_CLASS[status] ??
                          "border-muted-foreground/40 bg-muted text-muted-foreground",
                      )}
                    >
                      {CLIP_STATUS_LABEL[status] ?? status}
                    </span>
                    {clip.site_id && (
                      <span className="text-[10px] text-muted-foreground">
                        {clip.site_id}
                      </span>
                    )}
                  </div>
                  {clip.url && (
                    <a
                      href={clip.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block truncate text-[10px] text-primary hover:underline"
                    >
                      {clip.url}
                    </a>
                  )}
                </div>
                {clip.clip_relation_id && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-6 px-2 text-[10px] text-destructive hover:text-destructive"
                    onClick={() => onDelete(clip.clip_relation_id!)}
                  >
                    Remover
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function formatPackagingDimensions(p: PackagingData): string | null {
  const candidate = p.shipping ?? p.factoryBox;
  if (
    !candidate ||
    !(candidate.height && candidate.width && candidate.depth && candidate.weight)
  ) {
    return null;
  }
  const h = Math.round(candidate.height * 10) / 10;
  const w = Math.round(candidate.width * 10) / 10;
  const d = Math.round(candidate.depth * 10) / 10;
  const wg = Math.round(candidate.weight * 1000);
  return `${h}x${w}x${d},${wg}`;
}

function PublishStatusBanner({ ad }: { ad: AdRow | null }) {
  // Não publicado.
  if (!ad?.mlExternalItemId && !ad?.mlLastError) {
    return (
      <div className="rounded-md border border-dashed bg-muted/30 px-3 py-2 text-[11px] text-muted-foreground">
        Anúncio não publicado nesta conta ainda. Preencha os campos e clique
        em &ldquo;Publicar no ML&rdquo;.
      </div>
    );
  }
  // Publicado.
  if (ad.mlExternalItemId) {
    return (
      <div className="space-y-1 rounded-md border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-[11px]">
        <div className="flex items-center justify-between gap-2">
          <span className="font-medium text-emerald-900 dark:text-emerald-200">
            Publicado · {ad.mlExternalItemId}
            {ad.mlStatus && (
              <span className="ml-2 rounded-full border border-emerald-600/40 bg-background/50 px-1.5 py-0.5 text-[9px] uppercase tracking-wide">
                {ad.mlStatus}
              </span>
            )}
          </span>
          {ad.mlPermalink && (
            <a
              href={ad.mlPermalink}
              target="_blank"
              rel="noopener noreferrer"
              className="underline underline-offset-2 hover:text-foreground"
            >
              Abrir no Mercado Livre ↗
            </a>
          )}
        </div>
        {ad.mlPublishedAt && (
          <p className="text-[10px] text-muted-foreground">
            Publicado em {new Date(ad.mlPublishedAt).toLocaleString("pt-BR")}
          </p>
        )}
        <p className="text-[10px] italic text-muted-foreground">
          V1 não re-publica. Pra ajustes, edite direto no painel ML por
          enquanto.
        </p>
      </div>
    );
  }
  // Erro de publicação.
  return (
    <div className="space-y-1 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-[11px]">
      <p className="font-medium text-destructive">Falha na última publicação</p>
      <p className="text-foreground/80">{ad.mlLastError}</p>
    </div>
  );
}

// Thumb com retry automático: ML demora alguns segundos pra processar a
// imagem (especialmente uploads via URL). Se o load falha, espera 2s e
// tenta de novo até 4 vezes antes de mostrar placeholder.
function PictureThumb({ pic, idx }: { pic: Picture; idx: number }) {
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);
  const MAX_ATTEMPTS = 4;
  const baseUrl = pictureDisplayUrl(pic);
  // Query string força re-fetch ignorando cache do navegador a cada retry.
  const src = attempt === 0 ? baseUrl : `${baseUrl}?retry=${attempt}`;
  return (
    <>
      {failed ? (
        <div className="flex h-full w-full items-center justify-center bg-muted text-[9px] text-muted-foreground">
          Processando…
        </div>
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt={`Foto ${idx + 1}`}
          className="h-full w-full object-cover"
          onError={() => {
            if (attempt + 1 >= MAX_ATTEMPTS) {
              setFailed(true);
              return;
            }
            const next = attempt + 1;
            setTimeout(() => setAttempt(next), 2000 * next);
          }}
        />
      )}
    </>
  );
}

function PhotosForm({
  pictures,
  disabled,
  onChange,
  accountId,
}: {
  pictures: Picture[];
  disabled: boolean;
  onChange: (next: Picture[]) => void;
  accountId: string | null;
}) {
  const [uploading, setUploading] = useState(false);
  const [urlInput, setUrlInput] = useState("");
  const [urlAdding, setUrlAdding] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  async function handleAddByUrl() {
    const raw = urlInput.trim();
    if (!raw) return;
    if (pictures.length >= MAX_PICTURES) {
      toast.error(`Máximo de ${MAX_PICTURES} fotos.`);
      return;
    }
    setUrlAdding(true);
    try {
      const res = await fetch(`/api/integrations/mercadolivre/pictures`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: raw, accountId: accountId ?? undefined }),
      });
      const json = (await res.json()) as
        | { id: string; url: string | null; secureUrl: string | null }
        | { error: string };
      if (!res.ok || !("id" in json)) {
        throw new Error("error" in json ? json.error : "Falha ao baixar URL");
      }
      onChange([
        ...pictures,
        { id: json.id, url: json.url, secureUrl: json.secureUrl },
      ]);
      setUrlInput("");
      toast.success("Foto adicionada.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro inesperado");
    } finally {
      setUrlAdding(false);
    }
  }

  async function handleFiles(files: FileList | null) {
    if (!files || files.length === 0) return;
    const remaining = MAX_PICTURES - pictures.length;
    if (remaining <= 0) {
      toast.error(`Máximo de ${MAX_PICTURES} fotos.`);
      return;
    }
    const selected = Array.from(files).slice(0, remaining);
    setUploading(true);
    const uploaded: Picture[] = [];
    for (const file of selected) {
      const form = new FormData();
      form.append("file", file);
      if (accountId) form.append("accountId", accountId);
      try {
        const res = await fetch(`/api/integrations/mercadolivre/pictures`, {
          method: "POST",
          body: form,
        });
        const json = (await res.json()) as
          | { id: string; url: string | null; secureUrl: string | null }
          | { error: string };
        if (!res.ok || !("id" in json)) {
          throw new Error("error" in json ? json.error : "Falha no upload");
        }
        uploaded.push({
          id: json.id,
          url: json.url,
          secureUrl: json.secureUrl,
        });
      } catch (err) {
        toast.error(
          `Falha ao subir ${file.name}: ${err instanceof Error ? err.message : "erro"}`,
        );
      }
    }
    if (uploaded.length > 0) {
      onChange([...pictures, ...uploaded]);
      toast.success(
        uploaded.length === 1
          ? "Foto adicionada."
          : `${uploaded.length} fotos adicionadas.`,
      );
    }
    setUploading(false);
    if (inputRef.current) inputRef.current.value = "";
  }

  function move(idx: number, delta: number) {
    const next = [...pictures];
    const target = idx + delta;
    if (target < 0 || target >= next.length) return;
    [next[idx], next[target]] = [next[target], next[idx]];
    onChange(next);
  }

  function remove(idx: number) {
    const next = [...pictures];
    next.splice(idx, 1);
    onChange(next);
  }

  return (
    <div className="space-y-2 rounded-md border bg-muted/10 p-3">
      {pictures.length === 0 ? (
        <p className="py-2 text-center text-[11px] text-muted-foreground">
          Nenhuma foto. ML aceita até {MAX_PICTURES}; a primeira é a capa.
        </p>
      ) : (
        <div className="grid grid-cols-5 gap-2">
          {pictures.map((p, idx) => (
            <div
              key={p.id}
              className="group relative aspect-square overflow-hidden rounded border bg-background"
            >
              <PictureThumb pic={p} idx={idx} />
              {idx === 0 && (
                <span className="absolute left-1 top-1 rounded bg-accent/90 px-1 py-0.5 text-[8px] font-semibold uppercase text-foreground">
                  Capa
                </span>
              )}
              {!disabled && (
                <div className="absolute inset-x-0 bottom-0 flex justify-between gap-1 bg-black/50 p-1 opacity-0 transition-opacity group-hover:opacity-100">
                  <button
                    type="button"
                    onClick={() => move(idx, -1)}
                    disabled={idx === 0}
                    className="rounded bg-white/90 px-1 text-[10px] text-foreground disabled:opacity-30"
                    title="Mover pra esquerda"
                  >
                    ←
                  </button>
                  <button
                    type="button"
                    onClick={() => remove(idx)}
                    className="rounded bg-destructive/90 px-1 text-[10px] text-destructive-foreground"
                    title="Remover"
                  >
                    ×
                  </button>
                  <button
                    type="button"
                    onClick={() => move(idx, 1)}
                    disabled={idx === pictures.length - 1}
                    className="rounded bg-white/90 px-1 text-[10px] text-foreground disabled:opacity-30"
                    title="Mover pra direita"
                  >
                    →
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <p className="text-[10px] text-muted-foreground">
            {pictures.length}/{MAX_PICTURES} fotos
          </p>
          <div className="flex items-center gap-2">
            <input
              ref={inputRef}
              type="file"
              accept="image/*"
              multiple
              hidden
              onChange={(e) => handleFiles(e.target.files)}
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => inputRef.current?.click()}
              disabled={
                disabled || uploading || pictures.length >= MAX_PICTURES
              }
            >
              {uploading && (
                <Loader2 className="mr-1.5 h-3 w-3 animate-spin" />
              )}
              {uploading ? "Subindo…" : "Adicionar arquivos"}
            </Button>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Input
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                if (!urlAdding && !disabled && urlInput.trim()) handleAddByUrl();
              }
            }}
            placeholder="Cole uma URL de imagem (https://…)"
            disabled={
              disabled || urlAdding || pictures.length >= MAX_PICTURES
            }
            className="h-8 text-xs"
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleAddByUrl}
            disabled={
              disabled ||
              urlAdding ||
              !urlInput.trim() ||
              pictures.length >= MAX_PICTURES
            }
          >
            {urlAdding && <Loader2 className="mr-1.5 h-3 w-3 animate-spin" />}
            {urlAdding ? "Baixando…" : "Adicionar por URL"}
          </Button>
        </div>
      </div>
    </div>
  );
}

function VideoInput({
  raw,
  effectiveId,
  disabled,
  onRawChange,
}: {
  raw: string;
  effectiveId: string | null;
  disabled: boolean;
  onRawChange: (v: string) => void;
}) {
  const showInvalid = raw.trim().length > 0 && extractYoutubeId(raw) === null;
  return (
    <div className="space-y-2">
      <Input
        value={raw}
        onChange={(e) => onRawChange(e.target.value)}
        disabled={disabled}
        placeholder="URL do YouTube ou ID (ex.: dQw4w9WgXcQ)"
        className={cn(showInvalid && "border-destructive")}
      />
      {showInvalid && (
        <p className="text-[10px] text-destructive">
          Não reconheci como URL/ID do YouTube.
        </p>
      )}
      {effectiveId && (
        <div className="flex items-center gap-2 rounded-md border bg-background/50 p-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={`https://img.youtube.com/vi/${effectiveId}/default.jpg`}
            alt="thumbnail"
            className="h-[45px] w-[60px] rounded object-cover"
          />
          <div className="min-w-0 flex-1">
            <p className="truncate font-mono text-[10px] text-muted-foreground">
              {effectiveId}
            </p>
            <a
              href={`https://www.youtube.com/watch?v=${effectiveId}`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[10px] underline underline-offset-2 hover:text-foreground"
            >
              Abrir no YouTube ↗
            </a>
          </div>
        </div>
      )}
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
