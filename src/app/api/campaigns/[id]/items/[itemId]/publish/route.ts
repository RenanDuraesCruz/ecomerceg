import { z } from "zod";

import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { requireSessionWith } from "@/lib/account-scope";
import { mlFetch, MlFetchError } from "@/lib/ml-fetch";
import {
  buildMlItemPayload,
  parseMlError,
  resolveEffectiveAd,
  validateAdForPublish,
  type AdRowInput,
} from "@/lib/ad-publish";

// Publica o anúncio no Mercado Livre via `POST /items`.
//
// Body: { accountId: string }
//
// O scope "Todas as contas" (accountId=null) não publica — é só template.
// Cada conta ML tem seu próprio anúncio publicado e seu próprio estado
// (mlExternalItemId, permalink, status, lastError) na row CampaignItemAd
// (item, ML, accountId).
//
// V1 não republica: se a row específica já tem mlExternalItemId, retorna 409.

type MlItemResponse = {
  id: string;
  permalink?: string;
  status?: string;
};

const postSchema = z.object({
  accountId: z.string().min(1),
});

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
      title: true,
      salePrice: true,
      promoPrice: true,
      availableQuantity: true,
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

export async function POST(
  request: Request,
  ctx: RouteContext<"/api/campaigns/[id]/items/[itemId]/publish">,
) {
  const session = await auth();
  const guard = await requireSessionWith(session, "publicar_anuncio_ml");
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
  const parsed = postSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: "accountId obrigatório" }, { status: 400 });
  }
  const { accountId } = parsed.data;

  const account = await prisma.integrationAccount.findUnique({
    where: { id: accountId },
    select: {
      id: true,
      accountId: true,
      userId: true,
      provider: true,
      status: true,
      accessToken: true,
      refreshToken: true,
      tokenExpiresAt: true,
    },
  });
  if (
    !account ||
    account.accountId !== guard.accountId ||
    account.provider !== "MERCADO_LIVRE"
  ) {
    return Response.json({ error: "Conta inválida." }, { status: 400 });
  }
  if (account.status !== "CONNECTED") {
    return Response.json(
      { error: "Conta ML não está conectada." },
      { status: 400 },
    );
  }

  // Busca as 2 rows: row "Todas" (accountId=null) + row específica da conta.
  const adRows = await prisma.campaignItemAd.findMany({
    where: {
      campaignItemId: itemId,
      marketplace: "MERCADO_LIVRE",
      OR: [{ accountId: null }, { accountId }],
    },
  });
  const rowAll = adRows.find((r) => r.accountId === null) as
    | (AdRowInput & { id: string })
    | undefined;
  const rowAccount = adRows.find((r) => r.accountId === accountId) as
    | (AdRowInput & {
        id: string;
        mlExternalItemId: string | null;
      })
    | undefined;

  // V1: não republica. Se já tem mlExternalItemId na row da conta, bloqueia.
  if (rowAccount?.mlExternalItemId) {
    return Response.json(
      {
        error: "Anúncio já publicado.",
        mlExternalItemId: rowAccount.mlExternalItemId,
      },
      { status: 409 },
    );
  }

  const effective = resolveEffectiveAd(rowAll ?? null, rowAccount ?? null);

  // Estoque vem do Tiny (TinyProduct.stock, mantido por webhook/backfill).
  // Fallback pro CampaignItem.availableQuantity quando o SKU não tem espelho
  // local (Tiny desconectado ou produto novo ainda não sincronizado).
  let effectiveStock = item.availableQuantity;
  if (item.sku) {
    const tinyMatch = await prisma.tinyProduct.findFirst({
      where: {
        sku: item.sku,
        active: true,
        account: { accountId: guard.accountId, provider: "TINY_ERP" },
      },
      select: { stock: true },
    });
    if (tinyMatch?.stock != null) {
      effectiveStock = Math.max(1, tinyMatch.stock);
    }
  }

  // Pra validar atributos obrigatórios precisamos saber quais a categoria pede.
  // Usa o endpoint interno (mesmas regras de filtro). Também coletamos o set
  // de atributos válidos pra filtrar do payload aqueles que não pertencem
  // à categoria (sobras de quando o user trocou de categoria no dialog).
  let requiredAttributeIds: string[] = [];
  let validAttributeIds: Set<string> | null = null;
  if (effective.categoryId) {
    try {
      type RawAttr = { id: string; tags?: { required?: boolean; catalog_required?: boolean } };
      const all = await mlFetch<RawAttr[]>(
        account,
        `/categories/${encodeURIComponent(effective.categoryId)}/attributes`,
      );
      requiredAttributeIds = (all ?? [])
        .filter((a) => a.tags?.required || a.tags?.catalog_required)
        .map((a) => a.id);
      validAttributeIds = new Set((all ?? []).map((a) => a.id));
    } catch {
      // Se falhar a busca, prossegue sem validar atributos — ML vai recusar
      // se algo faltar; ainda assim o erro inline ajuda.
    }
  }
  // Sempre permitir esses (não vêm da lista de atributos da categoria mas
  // ML aceita / são funcionais pra venda):
  const alwaysInclude = new Set([
    "SELLER_SKU",
    "SELLER_PACKAGE_HEIGHT",
    "SELLER_PACKAGE_WIDTH",
    "SELLER_PACKAGE_LENGTH",
    "SELLER_PACKAGE_WEIGHT",
    "ITEM_CONDITION",
    "GTIN",
    "EMPTY_GTIN_REASON",
  ]);

  const issues = validateAdForPublish(
    effective,
    {
      title: item.title,
      sku: item.sku,
      salePrice: item.salePrice,
      promoPrice: item.promoPrice,
      availableQuantity: effectiveStock,
    },
    requiredAttributeIds,
  );
  if (issues.length > 0) {
    return Response.json(
      { error: "Faltam dados pra publicar.", issues },
      { status: 422 },
    );
  }

  const payload = buildMlItemPayload(effective, {
    title: item.title,
    sku: item.sku,
    salePrice: item.salePrice,
    promoPrice: item.promoPrice,
    availableQuantity: effectiveStock,
  });

  // Filtra atributos que não pertencem à categoria atual (sobras de categorias
  // anteriores que o user trocou no dialog). Mantém os "alwaysInclude" + os
  // que estão no set válido da categoria.
  if (validAttributeIds) {
    const before = payload.attributes.length;
    payload.attributes = payload.attributes.filter(
      (a) => alwaysInclude.has(a.id) || validAttributeIds!.has(a.id),
    );
    const removed = before - payload.attributes.length;
    if (removed > 0) {
      console.log(`[publish] filtrados ${removed} atributos fora da categoria ${effective.categoryId}`);
    }
  }

  let mlResponse: MlItemResponse;
  try {
    mlResponse = await mlFetch<MlItemResponse>(account, `/items`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  } catch (err) {
    if (err instanceof MlFetchError) {
      // Log do payload + resposta crua pra debug (aparece no terminal do dev).
      console.error("[publish] ML rejeitou. Payload enviado:", JSON.stringify(payload, null, 2));
      console.error("[publish] ML response body:", err.body);
      const parsedErr = parseMlError(err.body);
      const msgFull =
        parsedErr.causes.length > 0
          ? `${parsedErr.message} — ${parsedErr.causes
              .map((c) => c.message ?? c.code)
              .filter(Boolean)
              .join("; ")}`
          : `${parsedErr.message} — raw: ${(err.body ?? "").slice(0, 500)}`;
      // Persiste mlLastError na row da conta — cria se não existir
      await prisma.campaignItemAd.upsert({
        where: rowAccount
          ? { id: rowAccount.id }
          : {
              campaignItemId_marketplace_accountId: {
                campaignItemId: itemId,
                marketplace: "MERCADO_LIVRE",
                accountId,
              },
            },
        update: { mlLastError: msgFull },
        create: {
          campaignItemId: itemId,
          marketplace: "MERCADO_LIVRE",
          accountId,
          mlLastError: msgFull,
        },
      });
      return Response.json(
        {
          error: parsedErr.message,
          causes: parsedErr.causes,
          status: err.status,
        },
        { status: 502 },
      );
    }
    return Response.json(
      { error: err instanceof Error ? err.message : "Erro ML" },
      { status: 502 },
    );
  }

  // Descrição precisa ir num POST separado /items/{id}/description — ML
  // ignora o campo `description` no POST /items inicial. Erros aqui são
  // não-fatais (anúncio já foi criado, descrição é editável depois).
  const descText = effective.description?.trim() ?? "";
  if (descText) {
    try {
      await mlFetch(account, `/items/${encodeURIComponent(mlResponse.id)}/description`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plain_text: descText }),
      });
    } catch (err) {
      console.error(
        "[publish] descrição falhou (anúncio já criado, ok):",
        err instanceof Error ? err.message : err,
      );
    }
  }

  // Sucesso: upsert na row da conta com os dados do anúncio publicado.
  await prisma.campaignItemAd.upsert({
    where: rowAccount
      ? { id: rowAccount.id }
      : {
          campaignItemId_marketplace_accountId: {
            campaignItemId: itemId,
            marketplace: "MERCADO_LIVRE",
            accountId,
          },
        },
    update: {
      mlExternalItemId: mlResponse.id,
      mlPermalink: mlResponse.permalink ?? null,
      mlPublishedAt: new Date(),
      mlStatus: mlResponse.status ?? "active",
      mlLastError: null,
    },
    create: {
      campaignItemId: itemId,
      marketplace: "MERCADO_LIVRE",
      accountId,
      mlExternalItemId: mlResponse.id,
      mlPermalink: mlResponse.permalink ?? null,
      mlPublishedAt: new Date(),
      mlStatus: mlResponse.status ?? "active",
    },
  });

  return Response.json({
    id: mlResponse.id,
    permalink: mlResponse.permalink ?? null,
    status: mlResponse.status ?? "active",
  });
}
