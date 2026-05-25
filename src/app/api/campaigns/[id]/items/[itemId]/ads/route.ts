import { z } from "zod";

import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { requireSessionWith } from "@/lib/account-scope";
import {
  MARKETPLACE_PROVIDERS,
  PROVIDER_LABELS,
  type IntegrationProvider,
} from "@/lib/integrations";

// API de dados de anúncio por campaign item × marketplace × conta.
//
// Modelo mental do scope:
//   - (marketplace=ML, accountId=null) = defaults pra "Todos ML"
//   - (marketplace=ML, accountId=X)    = override pra a conta X
//
// GET devolve a lista de scopes disponíveis (baseada nas contas conectadas
// do user) + rows existentes de CampaignItemAd. O cliente sabe renderizar
// o dropdown e o form.
//
// PUT recebe o scope (marketplace+accountId) e os campos pra upsertar. Como
// SQLite/Prisma não enforça unique em coluna nullable, fazemos o dedup
// manualmente (lookup por (campaignItemId, marketplace, accountId) antes
// de create-vs-update).

type Scope = {
  marketplace: IntegrationProvider;
  accountId: string | null;
  label: string;
};

async function assertOwnership(
  accountIdScope: string,
  campaignId: string,
  itemId: string,
) {
  const item = await prisma.campaignItem.findUnique({
    where: { id: itemId },
    select: {
      id: true,
      campaignId: true,
      sku: true,
      salePrice: true,
      promoPrice: true,
      campaign: { select: { accountId: true } },
    },
  });
  if (
    !item ||
    item.campaignId !== campaignId ||
    item.campaign.accountId !== accountIdScope
  ) {
    return null;
  }
  return item;
}

export async function GET(
  _request: Request,
  ctx: RouteContext<"/api/campaigns/[id]/items/[itemId]/ads">,
) {
  const session = await auth();
  const guard = await requireSessionWith(session, "ver_campanhas");
  if (!guard.ok) return guard.response;
  const { id: campaignId, itemId } = await ctx.params;
  const item = await assertOwnership(guard.accountId, campaignId, itemId);
  if (!item) {
    return Response.json({ error: "Item não encontrado." }, { status: 404 });
  }

  // Contas conectadas de marketplaces (não ERPs). Cada marketplace presente
  // gera um scope "Todos" + um scope por conta.
  const accounts = await prisma.integrationAccount.findMany({
    where: {
      accountId: guard.accountId,
      status: "CONNECTED",
      provider: { in: [...MARKETPLACE_PROVIDERS] },
    },
    orderBy: [{ provider: "asc" }, { label: "asc" }],
    select: { id: true, provider: true, label: true },
  });

  const presentMarketplaces = new Set(accounts.map((a) => a.provider));
  const scopes: Scope[] = [];
  for (const mp of presentMarketplaces) {
    const provider = mp as IntegrationProvider;
    scopes.push({
      marketplace: provider,
      accountId: null,
      label: `${PROVIDER_LABELS[provider]} — Todas as contas`,
    });
    for (const a of accounts.filter((x) => x.provider === provider)) {
      scopes.push({
        marketplace: provider,
        accountId: a.id,
        label: `${PROVIDER_LABELS[provider]} — ${a.label}`,
      });
    }
  }

  const ads = await prisma.campaignItemAd.findMany({
    where: { campaignItemId: itemId },
    select: {
      id: true,
      marketplace: true,
      accountId: true,
      title: true,
      titleOverride: true,
      description: true,
      descriptionOverride: true,
      categoryId: true,
      categoryPath: true,
      categoryOverride: true,
      attributesJson: true,
      attributesOverride: true,
      packagingJson: true,
      packagingOverride: true,
      condition: true,
      conditionOverride: true,
      listingTypeId: true,
      listingTypeOverride: true,
      shippingJson: true,
      shippingOverride: true,
      videoId: true,
      videoOverride: true,
      picturesJson: true,
      picturesOverride: true,
      salePrice: true,
      salePriceOverride: true,
      promoPrice: true,
      promoPriceOverride: true,
      taxPercent: true,
      taxPercentOverride: true,
      warrantyType: true,
      warrantyTypeOverride: true,
      warrantyTimeValue: true,
      warrantyTimeUnit: true,
      warrantyTimeOverride: true,
      manualShippingCost: true,
      manualShippingCostOverride: true,
      mlExternalItemId: true,
      mlPermalink: true,
      mlPublishedAt: true,
      mlStatus: true,
      mlLastError: true,
      updatedAt: true,
    },
  });

  return Response.json({
    item: {
      id: item.id,
      sku: item.sku,
      salePrice: item.salePrice,
      promoPrice: item.promoPrice,
    },
    scopes,
    ads: ads.map((a) => ({
      ...a,
      updatedAt: a.updatedAt.toISOString(),
      mlPublishedAt: a.mlPublishedAt ? a.mlPublishedAt.toISOString() : null,
    })),
  });
}

const putSchema = z.object({
  marketplace: z.enum([...MARKETPLACE_PROVIDERS] as [string, ...string[]]),
  accountId: z.string().nullable(),
  title: z.string().max(200).nullable().optional(),
  titleOverride: z.boolean().optional(),
  description: z.string().max(5000).nullable().optional(),
  descriptionOverride: z.boolean().optional(),
  categoryId: z.string().max(50).nullable().optional(),
  categoryPath: z.string().max(500).nullable().optional(),
  categoryOverride: z.boolean().optional(),
  attributesJson: z.string().max(20000).nullable().optional(),
  attributesOverride: z.boolean().optional(),
  packagingJson: z.string().max(4000).nullable().optional(),
  packagingOverride: z.boolean().optional(),
  condition: z.enum(["new", "used"]).nullable().optional(),
  conditionOverride: z.boolean().optional(),
  listingTypeId: z.enum(["gold_special", "gold_pro"]).nullable().optional(),
  listingTypeOverride: z.boolean().optional(),
  shippingJson: z.string().max(500).nullable().optional(),
  shippingOverride: z.boolean().optional(),
  videoId: z
    .string()
    .regex(/^[A-Za-z0-9_-]{11}$/, "ID YouTube inválido")
    .nullable()
    .optional(),
  videoOverride: z.boolean().optional(),
  picturesJson: z.string().max(8000).nullable().optional(),
  picturesOverride: z.boolean().optional(),
  salePrice: z.number().nonnegative().nullable().optional(),
  salePriceOverride: z.boolean().optional(),
  promoPrice: z.number().nonnegative().nullable().optional(),
  promoPriceOverride: z.boolean().optional(),
  taxPercent: z.number().min(0).max(100).nullable().optional(),
  taxPercentOverride: z.boolean().optional(),
  warrantyType: z.string().max(50).nullable().optional(),
  warrantyTypeOverride: z.boolean().optional(),
  warrantyTimeValue: z.number().int().min(0).max(1000).nullable().optional(),
  warrantyTimeUnit: z.string().max(20).nullable().optional(),
  warrantyTimeOverride: z.boolean().optional(),
  manualShippingCost: z.number().min(0).nullable().optional(),
  manualShippingCostOverride: z.boolean().optional(),
});

export async function PUT(
  request: Request,
  ctx: RouteContext<"/api/campaigns/[id]/items/[itemId]/ads">,
) {
  const session = await auth();
  const guard = await requireSessionWith(session, "editar_campanha");
  if (!guard.ok) return guard.response;
  const { id: campaignId, itemId } = await ctx.params;
  const item = await assertOwnership(guard.accountId, campaignId, itemId);
  if (!item) {
    return Response.json({ error: "Item não encontrado." }, { status: 404 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "JSON inválido" }, { status: 400 });
  }
  const parsed = putSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: "Parâmetros inválidos" }, { status: 400 });
  }

  // Se accountId vem, valida ownership da conta (não pode override conta de
  // outra Account).
  if (parsed.data.accountId) {
    const account = await prisma.integrationAccount.findUnique({
      where: { id: parsed.data.accountId },
      select: { accountId: true, provider: true },
    });
    if (
      !account ||
      account.accountId !== guard.accountId ||
      account.provider !== parsed.data.marketplace
    ) {
      return Response.json({ error: "Conta inválida." }, { status: 400 });
    }
  }

  const existing = await prisma.campaignItemAd.findFirst({
    where: {
      campaignItemId: itemId,
      marketplace: parsed.data.marketplace,
      accountId: parsed.data.accountId,
    },
    select: { id: true },
  });

  const data = {
    title: parsed.data.title ?? null,
    titleOverride: parsed.data.titleOverride ?? false,
    description: parsed.data.description ?? null,
    descriptionOverride: parsed.data.descriptionOverride ?? false,
    categoryId: parsed.data.categoryId ?? null,
    categoryPath: parsed.data.categoryPath ?? null,
    categoryOverride: parsed.data.categoryOverride ?? false,
    attributesJson: parsed.data.attributesJson ?? null,
    attributesOverride: parsed.data.attributesOverride ?? false,
    packagingJson: parsed.data.packagingJson ?? null,
    packagingOverride: parsed.data.packagingOverride ?? false,
    condition: parsed.data.condition ?? null,
    conditionOverride: parsed.data.conditionOverride ?? false,
    listingTypeId: parsed.data.listingTypeId ?? null,
    listingTypeOverride: parsed.data.listingTypeOverride ?? false,
    shippingJson: parsed.data.shippingJson ?? null,
    shippingOverride: parsed.data.shippingOverride ?? false,
    videoId: parsed.data.videoId ?? null,
    videoOverride: parsed.data.videoOverride ?? false,
    picturesJson: parsed.data.picturesJson ?? null,
    picturesOverride: parsed.data.picturesOverride ?? false,
    salePrice: parsed.data.salePrice ?? null,
    salePriceOverride: parsed.data.salePriceOverride ?? false,
    promoPrice: parsed.data.promoPrice ?? null,
    promoPriceOverride: parsed.data.promoPriceOverride ?? false,
    taxPercent: parsed.data.taxPercent ?? null,
    taxPercentOverride: parsed.data.taxPercentOverride ?? false,
    warrantyType: parsed.data.warrantyType ?? null,
    warrantyTypeOverride: parsed.data.warrantyTypeOverride ?? false,
    warrantyTimeValue: parsed.data.warrantyTimeValue ?? null,
    warrantyTimeUnit: parsed.data.warrantyTimeUnit ?? null,
    warrantyTimeOverride: parsed.data.warrantyTimeOverride ?? false,
    manualShippingCost: parsed.data.manualShippingCost ?? null,
    manualShippingCostOverride: parsed.data.manualShippingCostOverride ?? false,
  };

  const ad = existing
    ? await prisma.campaignItemAd.update({
        where: { id: existing.id },
        data,
      })
    : await prisma.campaignItemAd.create({
        data: {
          campaignItemId: itemId,
          marketplace: parsed.data.marketplace,
          accountId: parsed.data.accountId,
          ...data,
        },
      });

  return Response.json({ ad: { ...ad, updatedAt: ad.updatedAt.toISOString() } });
}
