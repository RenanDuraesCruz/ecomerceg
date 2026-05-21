import { prisma } from "@/lib/prisma";
import {
  deleteTinyProduct,
  refreshStockForProduct,
  upsertTinyProductFromApi,
} from "@/lib/tiny-sync";

// Webhook receiver pra eventos do Tiny ERP.
//
// Autenticação: token via query string (`?token=<webhookToken>`) — gerado no
// callback OAuth e mostrado em /integracoes pra o usuário registrar no painel
// do Tiny. Sem token válido, rejeita 401.
//
// Payload Tiny v3 confirmado (capturado em 2026-05-21):
//   {
//     versao: "1.0.1",
//     cnpj: "...",
//     tipo: "estoque" | "produto.alterado" | etc.,
//     dados: { idProduto, sku, nome, saldo, ... }
//   }

type DadosEstoque = {
  idProduto?: number | string;
  sku?: string | null;
  nome?: string | null;
  saldo?: number | null;
};

type RawEvent = {
  versao?: string;
  cnpj?: string;
  tipo?: string;
  evento?: string;
  event?: string;
  acao?: string;
  dados?: DadosEstoque & Record<string, unknown>;
  // Fallback pra formatos antigos que vimos em outros webhooks Tiny.
  produto?: { id?: number | string } | number | string;
  produto_id?: number | string;
  recurso_id?: number | string;
  id?: number | string;
};

function classify(event: RawEvent): "stock" | "upsert" | "delete" | "unknown" {
  const kind = String(
    event.tipo ?? event.evento ?? event.event ?? event.acao ?? "",
  ).toLowerCase();
  if (kind.includes("estoque") || kind.includes("saldo")) return "stock";
  if (
    kind.includes("excluid") ||
    kind.includes("delete") ||
    kind.includes("removid") ||
    kind.includes("inativ")
  ) {
    return "delete";
  }
  if (
    kind.includes("criad") ||
    kind.includes("alterad") ||
    kind.includes("atualizad") ||
    kind.includes("create") ||
    kind.includes("update") ||
    kind.includes("modif")
  ) {
    return "upsert";
  }
  return "unknown";
}

function extractProductId(event: RawEvent): string | null {
  const candidates: Array<unknown> = [
    event.dados?.idProduto,
    typeof event.produto === "object" && event.produto !== null
      ? (event.produto as { id?: unknown }).id
      : event.produto,
    event.produto_id,
    event.recurso_id,
    event.id,
  ];
  for (const c of candidates) {
    if (c != null && c !== "") return String(c);
  }
  return null;
}

const MAX_EVENT_LOG = 200;

async function logEvent(
  accountId: string,
  data: {
    eventType: string;
    productExternalId: string | null;
    sku: string | null;
    productName: string | null;
    saldo: number | null;
    delta: number | null;
    raw: string;
  },
) {
  await prisma.tinyWebhookEvent.create({
    data: { accountId, ...data, raw: data.raw.slice(0, 4000) },
  });
  // FIFO trim — mantém só os 200 mais recentes por conta.
  const total = await prisma.tinyWebhookEvent.count({ where: { accountId } });
  if (total > MAX_EVENT_LOG) {
    const excess = total - MAX_EVENT_LOG;
    const oldest = await prisma.tinyWebhookEvent.findMany({
      where: { accountId },
      orderBy: { receivedAt: "asc" },
      take: excess,
      select: { id: true },
    });
    await prisma.tinyWebhookEvent.deleteMany({
      where: { id: { in: oldest.map((e) => e.id) } },
    });
  }
}

export async function POST(request: Request) {
  const url = new URL(request.url);
  const token = url.searchParams.get("token") ?? "";
  if (!token) {
    return Response.json({ error: "Missing token" }, { status: 401 });
  }

  const account = await prisma.integrationAccount.findFirst({
    where: { provider: "TINY_ERP", webhookToken: token },
    select: {
      id: true,
      accessToken: true,
      refreshToken: true,
      tokenExpiresAt: true,
      status: true,
    },
  });
  if (!account) {
    return Response.json({ error: "Invalid token" }, { status: 401 });
  }
  if (account.status !== "CONNECTED") {
    return Response.json({ ignored: true }, { status: 200 });
  }

  // Lê texto bruto primeiro pra preservar payload original no log.
  const rawText = await request.text();
  let body: RawEvent;
  try {
    body = JSON.parse(rawText) as RawEvent;
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const eventLabel = String(
    body.tipo ?? body.evento ?? body.event ?? body.acao ?? "desconhecido",
  ).slice(0, 80);
  const productId = extractProductId(body);
  const dadosSku = body.dados?.sku ?? null;
  const dadosNome = body.dados?.nome ?? null;
  const dadosSaldo =
    typeof body.dados?.saldo === "number" && Number.isFinite(body.dados.saldo)
      ? Math.max(0, Math.floor(body.dados.saldo))
      : null;
  const action = classify(body);

  // Atualização do estoque (caso evento de estoque com saldo no payload).
  let delta: number | null = null;
  if (action === "stock" && productId != null && dadosSaldo != null) {
    const prev = await prisma.tinyProduct.findFirst({
      where: { accountId: account.id, externalId: productId },
      select: { stock: true },
    });
    if (prev?.stock != null) delta = dadosSaldo - prev.stock;
    await prisma.tinyProduct.updateMany({
      where: { accountId: account.id, externalId: productId },
      data: { stock: dadosSaldo, stockUpdatedAt: new Date() },
    });
  }

  // Atualiza contadores + persiste evento (sempre, mesmo se action=unknown).
  await prisma.integrationAccount.update({
    where: { id: account.id },
    data: {
      webhookLastAt: new Date(),
      webhookLastEvent: eventLabel,
      webhookCount: { increment: 1 },
    },
  });
  await logEvent(account.id, {
    eventType: eventLabel,
    productExternalId: productId,
    sku: dadosSku,
    productName: dadosNome,
    saldo: dadosSaldo,
    delta,
    raw: rawText,
  });

  // Eventos que não são de estoque seguem o caminho antigo (produto upsert/delete).
  try {
    if (action === "stock") {
      // Se o saldo veio no payload, já atualizamos acima. Senão (raro), busca via API.
      if (dadosSaldo == null && productId) {
        await refreshStockForProduct(
          {
            id: account.id,
            accessToken: account.accessToken,
            refreshToken: account.refreshToken,
            tokenExpiresAt: account.tokenExpiresAt,
          },
          productId,
        );
      }
      return Response.json({ ok: true, action: "stock_updated", productId, saldo: dadosSaldo, delta });
    }
    if (!productId) {
      return Response.json({ ignored: true, reason: "no_product_id", eventType: eventLabel });
    }
    if (action === "delete") {
      await deleteTinyProduct(account.id, productId);
      return Response.json({ ok: true, action: "deleted", productId });
    }
    if (action === "upsert") {
      await upsertTinyProductFromApi(
        {
          id: account.id,
          accessToken: account.accessToken,
          refreshToken: account.refreshToken,
          tokenExpiresAt: account.tokenExpiresAt,
        },
        productId,
      );
      return Response.json({ ok: true, action: "upserted", productId });
    }
    // Tipo desconhecido — tenta upsert defensivamente.
    await upsertTinyProductFromApi(
      {
        id: account.id,
        accessToken: account.accessToken,
        refreshToken: account.refreshToken,
        tokenExpiresAt: account.tokenExpiresAt,
      },
      productId,
    );
    return Response.json({ ok: true, action: "upserted_fallback", productId, eventType: eventLabel });
  } catch (err) {
    console.error("[tiny webhook] erro processando:", err);
    return Response.json(
      { error: err instanceof Error ? err.message : "Erro inesperado" },
      { status: 500 },
    );
  }
}

export async function GET() {
  return Response.json({
    service: "ecomerceg",
    handler: "tiny webhook receiver",
    method: "POST esperado",
  });
}
