// Helpers de publicação de anúncio no Mercado Livre.
//
// Compõe os dados efetivos a partir das rows `CampaignItemAd` (defaults da
// row "Todas as contas" + overrides da conta específica), valida e monta o
// payload pra `POST /items` do ML.

export type AdRowInput = {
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
  condition: string | null;
  conditionOverride: boolean;
  listingTypeId: string | null;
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
};

export type EffectiveAd = {
  title: string | null;
  description: string | null;
  categoryId: string | null;
  attributes: Record<string, { value_id?: string; value_name?: string }>;
  packaging: PackagingData;
  condition: string | null;
  listingTypeId: string | null;
  shipping: ShippingData;
  videoId: string | null;
  pictures: { id: string; url: string | null; secureUrl: string | null }[];
  salePrice: number | null;
  promoPrice: number | null;
  taxPercent: number | null;
  warrantyType: string | null;
  warrantyTimeValue: number | null;
  warrantyTimeUnit: string | null;
};

export type PackagingData = {
  hasFactoryBox: boolean | null;
  factoryBox?: Dimensions;
  hasExtraPackaging?: boolean | null;
  shipping?: Dimensions;
};

export type Dimensions = {
  height?: number | null;
  width?: number | null;
  depth?: number | null;
  weight?: number | null;
};

export type ShippingData = {
  flex: boolean;
  freeShipping: boolean;
  localPickUp: boolean;
};

export type CampaignItemForPublish = {
  title: string;
  sku: string;
  salePrice: number;
  promoPrice: number | null;
  availableQuantity: number;
};

export type ValidationIssue = { field: string; message: string };

// ---------- Parsers (defensivos contra JSON inválido) ----------

function parseJsonObject(json: string | null): Record<string, unknown> | null {
  if (!json) return null;
  try {
    const v = JSON.parse(json);
    return v && typeof v === "object" && !Array.isArray(v)
      ? (v as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function parseJsonArray(json: string | null): unknown[] {
  if (!json) return [];
  try {
    const v = JSON.parse(json);
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

function parseAttrs(
  json: string | null,
): Record<string, { value_id?: string; value_name?: string }> {
  const obj = parseJsonObject(json);
  if (!obj) return {};
  const out: Record<string, { value_id?: string; value_name?: string }> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v && typeof v === "object") {
      const vv = v as { value_id?: unknown; value_name?: unknown };
      out[k] = {
        value_id: typeof vv.value_id === "string" ? vv.value_id : undefined,
        value_name:
          typeof vv.value_name === "string" ? vv.value_name : undefined,
      };
    }
  }
  return out;
}

function parsePackaging(json: string | null): PackagingData {
  const obj = parseJsonObject(json);
  if (!obj) return { hasFactoryBox: null };
  return obj as PackagingData;
}

function parseShipping(json: string | null): ShippingData {
  const obj = parseJsonObject(json);
  if (!obj) return { flex: false, freeShipping: false, localPickUp: false };
  return {
    flex: Boolean(obj.flex),
    freeShipping: Boolean(obj.freeShipping),
    localPickUp: Boolean(obj.localPickUp),
  };
}

function parsePictures(
  json: string | null,
): { id: string; url: string | null; secureUrl: string | null }[] {
  return parseJsonArray(json)
    .filter(
      (p): p is { id: string } =>
        Boolean(p) && typeof p === "object" && "id" in (p as object),
    )
    .map((p) => {
      const px = p as {
        id: string;
        url?: string | null;
        secureUrl?: string | null;
      };
      return { id: px.id, url: px.url ?? null, secureUrl: px.secureUrl ?? null };
    });
}

// ---------- Composição "row da conta" + "row Todas" ----------

export function resolveEffectiveAd(
  rowAll: AdRowInput | null,
  rowAccount: AdRowInput | null,
): EffectiveAd {
  // Por campo: se a row específica tem override=true, usa o valor dela;
  // senão herda da row "Todas". Se nenhuma das duas tem o dado, fica null.
  function pick<K extends keyof AdRowInput>(
    key: K,
    overrideKey: keyof AdRowInput,
  ): AdRowInput[K] | null {
    if (rowAccount && rowAccount[overrideKey]) return rowAccount[key];
    if (rowAll) return rowAll[key];
    if (rowAccount) return rowAccount[key];
    return null;
  }
  return {
    title: pick("title", "titleOverride") as string | null,
    description: pick("description", "descriptionOverride") as string | null,
    categoryId: pick("categoryId", "categoryOverride") as string | null,
    attributes: parseAttrs(
      pick("attributesJson", "attributesOverride") as string | null,
    ),
    packaging: parsePackaging(
      pick("packagingJson", "packagingOverride") as string | null,
    ),
    condition: pick("condition", "conditionOverride") as string | null,
    listingTypeId: pick("listingTypeId", "listingTypeOverride") as
      | string
      | null,
    shipping: parseShipping(
      pick("shippingJson", "shippingOverride") as string | null,
    ),
    videoId: pick("videoId", "videoOverride") as string | null,
    pictures: parsePictures(
      pick("picturesJson", "picturesOverride") as string | null,
    ),
    salePrice: pick("salePrice", "salePriceOverride") as number | null,
    promoPrice: pick("promoPrice", "promoPriceOverride") as number | null,
    taxPercent: pick("taxPercent", "taxPercentOverride") as number | null,
    warrantyType: pick("warrantyType", "warrantyTypeOverride") as string | null,
    warrantyTimeValue: pick("warrantyTimeValue", "warrantyTimeOverride") as
      | number
      | null,
    warrantyTimeUnit: pick("warrantyTimeUnit", "warrantyTimeOverride") as
      | string
      | null,
  };
}

// ---------- Validação pré-publicação ----------

export function validateAdForPublish(
  ad: EffectiveAd,
  item: CampaignItemForPublish,
  requiredAttributeIds: string[],
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  if (!ad.categoryId) issues.push({ field: "category", message: "Categoria obrigatória" });
  const title = (ad.title ?? item.title ?? "").trim();
  if (title.length < 3)
    issues.push({ field: "title", message: "Título precisa ter ao menos 3 caracteres" });
  if (title.length > 60)
    issues.push({ field: "title", message: "Título do ML é limitado a 60 caracteres" });
  if (!ad.description || !ad.description.trim())
    issues.push({ field: "description", message: "Descrição obrigatória" });
  if (!ad.condition || (ad.condition !== "new" && ad.condition !== "used"))
    issues.push({ field: "condition", message: "Condição (Novo/Usado) obrigatória" });
  if (!ad.listingTypeId)
    issues.push({ field: "listingType", message: "Tipo de anúncio (Clássico/Premium) obrigatório" });
  if (ad.pictures.length === 0)
    issues.push({ field: "pictures", message: "Adicione ao menos 1 foto" });

  for (const attrId of requiredAttributeIds) {
    const v = ad.attributes[attrId];
    if (!v || (!v.value_id && !v.value_name?.trim())) {
      issues.push({
        field: `attribute:${attrId}`,
        message: `Característica obrigatória "${attrId}" não preenchida`,
      });
    }
  }

  const dims = pickShippingDimensions(ad.packaging);
  if (!dims) {
    issues.push({
      field: "packaging",
      message: "Embalagem precisa ter altura, largura, profundidade e peso",
    });
  }

  const price = resolveEffectivePrice(ad, item);
  if (!(price > 0))
    issues.push({ field: "price", message: "Preço deve ser maior que zero" });
  if (!(item.availableQuantity > 0))
    issues.push({ field: "stock", message: "Estoque deve ser ao menos 1" });

  return issues;
}

// Preço final pro payload: usa salePrice (override do anúncio > default do
// CampaignItem). promoPrice fica reservado pra uso futuro em promoções.
export function resolveEffectivePrice(
  ad: EffectiveAd,
  item: CampaignItemForPublish,
): number {
  return ad.salePrice ?? item.salePrice;
}

// ---------- Construção do payload ML ----------

function pickShippingDimensions(p: PackagingData): Dimensions | null {
  // Prefere shipping (caixa final de envio); se vazio, cai pra factoryBox.
  const shipping = p.shipping ?? null;
  const factory = p.factoryBox ?? null;
  const candidate =
    shipping && hasAllDims(shipping)
      ? shipping
      : factory && hasAllDims(factory)
        ? factory
        : null;
  return candidate;
}

function hasAllDims(d: Dimensions): boolean {
  return (
    typeof d.height === "number" &&
    d.height > 0 &&
    typeof d.width === "number" &&
    d.width > 0 &&
    typeof d.depth === "number" &&
    d.depth > 0 &&
    typeof d.weight === "number" &&
    d.weight > 0
  );
}

export function formatMlDimensions(p: PackagingData): string | null {
  const d = pickShippingDimensions(p);
  if (!d) return null;
  const h = round1(d.height!);
  const w = round1(d.width!);
  const dp = round1(d.depth!);
  // Peso ML em gramas (recebemos em kg).
  const wg = Math.round(d.weight! * 1000);
  return `${h}x${w}x${dp},${wg}`;
}

function round1(n: number) {
  return Math.round(n * 10) / 10;
}

export type MlItemPayload = {
  // No modelo User Products (seller tem tag `user_product_seller`), `title`
  // NÃO é enviado — ML deriva do family_name. Confirmado por devsupport ML
  // em 2026-05-21. Pra sellers UP, enviar title quebra com erro opaco
  // `body.invalid_fields [title]` + cause vazio.
  // (Pra sellers não-UP, voltar a enviar title quando suportarmos esse cenário.)
  family_name: string;
  // sale_terms armazena info "fora dos atributos" como garantia. ML aceita
  // WARRANTY_TYPE + WARRANTY_TIME (com value_struct number+unit).
  sale_terms?: Array<{
    id: string;
    value_id?: string;
    value_name?: string;
  }>;
  category_id: string;
  price: number;
  currency_id: "BRL";
  available_quantity: number;
  buying_mode: "buy_it_now";
  listing_type_id: string;
  condition: "new" | "used";
  description: { plain_text: string };
  pictures: { id: string }[];
  attributes: { id: string; value_id?: string; value_name?: string }[];
  shipping: {
    mode: "me2";
    local_pick_up: boolean;
    free_shipping: boolean;
    tags: string[];
    dimensions?: string;
  };
  video_id?: string;
};

export function buildMlItemPayload(
  ad: EffectiveAd,
  item: CampaignItemForPublish,
): MlItemPayload {
  const title = (ad.title ?? item.title).trim();
  const price = resolveEffectivePrice(ad, item);
  const dims = formatMlDimensions(ad.packaging);
  const attributes = Object.entries(ad.attributes)
    .filter(([, v]) => v.value_id || v.value_name)
    .map(([id, v]) => ({
      id,
      ...(v.value_id ? { value_id: v.value_id } : {}),
      ...(v.value_name ? { value_name: v.value_name } : {}),
    }));
  // Inject SELLER_SKU automático (boa prática pra rastrear o anúncio pelo
  // SKU interno). Não sobrescreve se o user já preencheu manualmente.
  const sku = item.sku?.trim();
  if (sku && !attributes.some((a) => a.id === "SELLER_SKU")) {
    attributes.push({ id: "SELLER_SKU", value_name: sku });
  }
  // SELLER_PACKAGE_* — pra sellers UP, ML exige altura/largura/comprimento/peso
  // como ATRIBUTOS separados (não só dentro de shipping.dimensions).
  // Confirmado por validation_error cause_id 5400 em 2026-05-21.
  // Pacote vem em cm/kg na nossa estrutura; ML quer "N cm" / "N g".
  const pkg = ad.packaging.shipping ?? ad.packaging.factoryBox;
  if (pkg && pkg.height && pkg.width && pkg.depth && pkg.weight) {
    const sellerPkg: Array<{ id: string; value_name: string }> = [
      { id: "SELLER_PACKAGE_HEIGHT", value_name: `${round1(pkg.height)} cm` },
      { id: "SELLER_PACKAGE_WIDTH", value_name: `${round1(pkg.width)} cm` },
      { id: "SELLER_PACKAGE_LENGTH", value_name: `${round1(pkg.depth)} cm` },
      { id: "SELLER_PACKAGE_WEIGHT", value_name: `${Math.round(pkg.weight * 1000)} g` },
    ];
    for (const p of sellerPkg) {
      if (!attributes.some((a) => a.id === p.id)) attributes.push(p);
    }
  }
  // Sale terms — garantia. Quando warrantyType é "6150835" (sem garantia),
  // não envia WARRANTY_TIME (não faz sentido).
  const saleTerms: NonNullable<MlItemPayload["sale_terms"]> = [];
  if (ad.warrantyType) {
    saleTerms.push({
      id: "WARRANTY_TYPE",
      value_id: ad.warrantyType,
    });
    if (
      ad.warrantyType !== "6150835" &&
      ad.warrantyTimeValue != null &&
      ad.warrantyTimeValue > 0 &&
      ad.warrantyTimeUnit
    ) {
      saleTerms.push({
        id: "WARRANTY_TIME",
        value_name: `${ad.warrantyTimeValue} ${ad.warrantyTimeUnit}`,
      });
    }
  }

  const payload: MlItemPayload = {
    // family_name = o nome descritivo (antigamente o title). No modelo UP, ML
    // usa family_name como identificador da família + título efetivo do anúncio.
    family_name: title,
    category_id: ad.categoryId!,
    price,
    currency_id: "BRL",
    available_quantity: item.availableQuantity,
    buying_mode: "buy_it_now",
    listing_type_id: ad.listingTypeId!,
    condition: (ad.condition as "new" | "used") ?? "new",
    description: { plain_text: ad.description ?? "" },
    pictures: ad.pictures.map((p) => ({ id: p.id })),
    attributes,
    shipping: {
      mode: "me2",
      local_pick_up: ad.shipping.localPickUp,
      free_shipping: ad.shipping.freeShipping,
      tags: ad.shipping.flex ? ["self_service_in"] : [],
      ...(dims ? { dimensions: dims } : {}),
    },
    ...(saleTerms.length > 0 ? { sale_terms: saleTerms } : {}),
  };
  if (ad.videoId) payload.video_id = ad.videoId;
  return payload;
}

// ---------- Parser de erro ML ----------

export type MlErrorCause = { code?: string; message?: string };

export function parseMlError(body: string | undefined): {
  message: string;
  causes: MlErrorCause[];
} {
  if (!body) return { message: "Erro desconhecido", causes: [] };
  try {
    const parsed = JSON.parse(body) as {
      message?: string;
      error?: string;
      cause?: MlErrorCause[];
    };
    const causes = Array.isArray(parsed.cause) ? parsed.cause : [];
    // ML retorna `message` (genérico, ex: "body.invalid_fields") + `error`
    // (descritivo, ex: "The fields [title] are invalid..."). Combina ambos
    // se vierem; senão usa o que tiver.
    const msg = parsed.message ?? "";
    const detail = parsed.error ?? "";
    const combined =
      msg && detail && msg !== detail
        ? `${msg} — ${detail}`
        : (msg || detail || body.slice(0, 200));
    return { message: combined, causes };
  } catch {
    return { message: body.slice(0, 200), causes: [] };
  }
}
