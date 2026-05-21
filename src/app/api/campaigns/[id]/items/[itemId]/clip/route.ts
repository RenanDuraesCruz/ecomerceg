import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { mlFetch, MlFetchError } from "@/lib/ml-fetch";

// Proxy autenticado pro endpoint de Clips do Mercado Livre.
//
// ⚠️ EXPERIMENTAL: a doc oficial só descreve `/marketplace/items/{CBT_ITEM_ID}/clips/...`
// (produtos CBT/Global Selling). Não confirmamos via doc pública se o mesmo
// caminho funciona com IDs MLB regulares. Se ML responder 404 aqui, é sinal
// de que o endpoint não cobre vendas locais e precisa de outro caminho
// (provavelmente ticket pro devsupport da ML).
//
// Constraints (doc oficial): MP4/MOV/MPEG/AVI, 9:16, 10–60s, ≤ 280 MB,
// ≥ 360x640. Moderação async 24–48h. Status: UNDER_REVIEW, PUBLISHED,
// REJECTED, TRANSCODING_REJECTED, PAUSED.

const MAX_BYTES = 280 * 1024 * 1024; // 280 MB

type ClipFromMl = {
  clip_relation_id?: string;
  clip_uuid?: string;
  moderation_status?: string;
  url?: string;
  thumbnail?: string;
  site_id?: string;
};

async function loadContext(
  userId: string,
  campaignId: string,
  itemId: string,
  accountId: string,
) {
  const item = await prisma.campaignItem.findUnique({
    where: { id: itemId },
    select: {
      id: true,
      campaignId: true,
      campaign: { select: { userId: true } },
    },
  });
  if (
    !item ||
    item.campaignId !== campaignId ||
    item.campaign.userId !== userId
  ) {
    return { error: "Item não encontrado.", status: 404 as const };
  }
  const ad = await prisma.campaignItemAd.findFirst({
    where: {
      campaignItemId: itemId,
      marketplace: "MERCADO_LIVRE",
      accountId,
    },
    select: { mlExternalItemId: true },
  });
  if (!ad?.mlExternalItemId) {
    return {
      error: "Publique o anúncio nessa conta antes de subir clip.",
      status: 409 as const,
    };
  }
  const account = await prisma.integrationAccount.findUnique({
    where: { id: accountId },
    select: {
      id: true,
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
    account.userId !== userId ||
    account.provider !== "MERCADO_LIVRE" ||
    account.status !== "CONNECTED"
  ) {
    return { error: "Conta ML inválida.", status: 400 as const };
  }
  return { account, mlbId: ad.mlExternalItemId };
}

export async function GET(
  request: Request,
  ctx: RouteContext<"/api/campaigns/[id]/items/[itemId]/clip">,
) {
  const session = await auth();
  if (!session?.user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id: campaignId, itemId } = await ctx.params;
  const url = new URL(request.url);
  const accountId = url.searchParams.get("accountId");
  if (!accountId) {
    return Response.json({ error: "accountId obrigatório" }, { status: 400 });
  }
  const ctxOrErr = await loadContext(session.user.id, campaignId, itemId, accountId);
  if ("error" in ctxOrErr) {
    return Response.json({ error: ctxOrErr.error }, { status: ctxOrErr.status });
  }
  const { account, mlbId } = ctxOrErr;
  try {
    const data = await mlFetch<{ clips?: ClipFromMl[] } | ClipFromMl[]>(
      account,
      `/marketplace/items/${encodeURIComponent(mlbId)}/clips`,
    );
    const clips = Array.isArray(data) ? data : (data.clips ?? []);
    return Response.json({ clips });
  } catch (err) {
    if (err instanceof MlFetchError) {
      return Response.json(
        { error: `ML ${err.status}: ${err.body || err.message}` },
        { status: 502 },
      );
    }
    return Response.json(
      { error: err instanceof Error ? err.message : "Erro ML" },
      { status: 502 },
    );
  }
}

export async function POST(
  request: Request,
  ctx: RouteContext<"/api/campaigns/[id]/items/[itemId]/clip">,
) {
  const session = await auth();
  if (!session?.user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id: campaignId, itemId } = await ctx.params;

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return Response.json({ error: "Formato inválido (esperado multipart)" }, { status: 400 });
  }
  const file = form.get("file");
  const accountId = form.get("accountId");
  if (typeof accountId !== "string" || !accountId) {
    return Response.json({ error: "accountId obrigatório" }, { status: 400 });
  }
  if (!(file instanceof File)) {
    return Response.json({ error: "Arquivo (file) obrigatório" }, { status: 400 });
  }
  if (file.size > MAX_BYTES) {
    return Response.json(
      { error: `Arquivo acima de 280 MB (tem ${(file.size / 1024 / 1024).toFixed(1)} MB)` },
      { status: 413 },
    );
  }

  const ctxOrErr = await loadContext(session.user.id, campaignId, itemId, accountId);
  if ("error" in ctxOrErr) {
    return Response.json({ error: ctxOrErr.error }, { status: ctxOrErr.status });
  }
  const { account, mlbId } = ctxOrErr;

  // Repassa o arquivo pro endpoint ML como multipart. Body novo (não reusa o
  // FormData original pra evitar carregar accountId pro upstream).
  const upstreamForm = new FormData();
  upstreamForm.append("file", file);
  // Sites vazio = todos os sites disponíveis na conta (default doc oficial).
  upstreamForm.append("sites", JSON.stringify([{ site_id: "MLB" }]));

  try {
    const data = await mlFetch<unknown>(
      account,
      `/marketplace/items/${encodeURIComponent(mlbId)}/clips/upload`,
      {
        method: "POST",
        body: upstreamForm,
      },
    );
    return Response.json({ ok: true, ml: data });
  } catch (err) {
    if (err instanceof MlFetchError) {
      // 404 aqui provavelmente = endpoint não suporta MLB regular (só CBT).
      // Mensagem dedicada pra usuário não ficar perdido.
      const hint =
        err.status === 404
          ? " (provavelmente Clips não cobre anúncios não-CBT; abrir ticket ML devsupport)"
          : "";
      return Response.json(
        { error: `ML ${err.status}: ${err.body || err.message}${hint}` },
        { status: 502 },
      );
    }
    return Response.json(
      { error: err instanceof Error ? err.message : "Erro ML" },
      { status: 502 },
    );
  }
}

export async function DELETE(
  request: Request,
  ctx: RouteContext<"/api/campaigns/[id]/items/[itemId]/clip">,
) {
  const session = await auth();
  if (!session?.user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id: campaignId, itemId } = await ctx.params;
  const url = new URL(request.url);
  const accountId = url.searchParams.get("accountId");
  const clipRelationId = url.searchParams.get("clipRelationId");
  if (!accountId || !clipRelationId) {
    return Response.json(
      { error: "accountId e clipRelationId obrigatórios" },
      { status: 400 },
    );
  }
  const ctxOrErr = await loadContext(session.user.id, campaignId, itemId, accountId);
  if ("error" in ctxOrErr) {
    return Response.json({ error: ctxOrErr.error }, { status: ctxOrErr.status });
  }
  const { account, mlbId } = ctxOrErr;
  try {
    await mlFetch(
      account,
      `/marketplace/items/${encodeURIComponent(mlbId)}/clips/${encodeURIComponent(clipRelationId)}`,
      { method: "DELETE" },
    );
    return Response.json({ ok: true });
  } catch (err) {
    if (err instanceof MlFetchError) {
      return Response.json(
        { error: `ML ${err.status}: ${err.body || err.message}` },
        { status: 502 },
      );
    }
    return Response.json(
      { error: err instanceof Error ? err.message : "Erro ML" },
      { status: 502 },
    );
  }
}
