import { prisma } from "@/lib/prisma";
import {
  deleteTinyProduct,
  refreshStockForProduct,
  upsertTinyProductFromApi,
} from "@/lib/tiny-sync";

// Webhook receiver pra eventos de produto do Tiny ERP.
//
// Autenticação: token via query string (`?token=<webhookToken>`) — gerado no
// callback OAuth e mostrado em /integracoes pra o usuário registrar no painel
// do Tiny. Sem token válido, rejeita 401.
//
// Payload: não temos schema oficial confirmado da Olist. O handler é defensivo
// e cobre múltiplos formatos prováveis (campos `tipo`/`evento`/`event`,
// `produto.id`/`recurso_id`/`id`). Ao receber um payload inesperado, loga e
// retorna 200 pra não ficar replay-pinging — só age quando reconhece.

type RawEvent = Record<string, unknown> & {
  tipo?: string;
  evento?: string;
  event?: string;
  acao?: string;
  produto?: { id?: number | string } | number | string;
  produto_id?: number | string;
  recurso_id?: number | string;
  id?: number | string;
};

function classify(event: RawEvent): "upsert" | "delete" | "stock" | "unknown" {
  const kind = String(
    event.tipo ?? event.evento ?? event.event ?? event.acao ?? "",
  ).toLowerCase();
  // Eventos de estoque do Tiny (lançamento, alteração de saldo) — refresh do
  // saldo via /estoque/{id} sem mexer no resto do produto.
  if (kind.includes("estoque") || kind.includes("saldo")) {
    return "stock";
  }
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
    // Webhook chegou pra conta desconectada — ignora silenciosamente pra não
    // gerar retry storm. Tiny vai reentregar quando configurarem de novo.
    return Response.json({ ignored: true }, { status: 200 });
  }

  let body: RawEvent;
  try {
    body = (await request.json()) as RawEvent;
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const eventLabel = String(
    body.tipo ?? body.evento ?? body.event ?? body.acao ?? "desconhecido",
  ).slice(0, 80);

  // Marca recebimento ANTES de processar — assim user vê "chegou" mesmo se
  // o processamento falhar depois.
  await prisma.integrationAccount.update({
    where: { id: account.id },
    data: {
      webhookLastAt: new Date(),
      webhookLastEvent: eventLabel,
      webhookCount: { increment: 1 },
    },
  });

  const productId = extractProductId(body);
  if (!productId) {
    console.warn("[tiny webhook] payload sem produto.id:", body);
    return Response.json({ ignored: true, reason: "no_product_id" });
  }

  const action = classify(body);

  try {
    if (action === "stock") {
      const result = await refreshStockForProduct(account, productId);
      return Response.json({ ok: true, action: "stock_refreshed", productId, ...result });
    }
    if (action === "delete") {
      await deleteTinyProduct(account.id, productId);
      return Response.json({ ok: true, action: "deleted", productId });
    }
    if (action === "upsert") {
      await upsertTinyProductFromApi(account, productId);
      return Response.json({ ok: true, action: "upserted", productId });
    }
    // Tipo desconhecido — tenta upsert defensivamente. O upsertFromApi já
    // cobre o caso de o produto não existir mais (delete).
    await upsertTinyProductFromApi(account, productId);
    return Response.json({
      ok: true,
      action: "upserted_fallback",
      productId,
      eventType: body.tipo ?? body.evento ?? body.event ?? null,
    });
  } catch (err) {
    console.error("[tiny webhook] erro processando:", err);
    return Response.json(
      { error: err instanceof Error ? err.message : "Erro inesperado" },
      { status: 500 },
    );
  }
}

// GET pra ping/health-check do painel do Tiny (alguns serviços fazem GET pra
// validar a URL antes de salvar). Retorna 200 com info do app.
export async function GET() {
  return Response.json({
    service: "ecomerceg",
    handler: "tiny webhook receiver",
    method: "POST esperado",
  });
}
