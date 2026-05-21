import { prisma } from "@/lib/prisma";
import { tinyFetch } from "@/lib/tiny-fetch";

// Paginação Tiny v3: aceita `offset` + `limit` (em inglês). Os parâmetros
// `pagina`/`limite` (português) são silenciosamente ignorados — sempre
// retorna a primeira página com 100 itens, causando loop infinito.
const PAGE_SIZE = 100;
const MAX_PAGES = 500; // safety cap (50k produtos); evita loop infinito se API quebrar
// Pause entre páginas pra ficar dentro do rate limit do Tiny (~60-120 req/min).
// 500ms entre requests = 120 req/min máximo, com margem de segurança.
const PAGE_DELAY_MS = 500;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
// Progresso é salvo no campo `lastSyncError` da `IntegrationAccount` como log
// textual ("Sincronizando 1240 produtos…"). Não é erro de fato — quando termina
// com sucesso, é zerado. Reaproveita coluna existente sem migration extra.

type TinyAccount = {
  id: string;
  accessToken: string | null;
  refreshToken: string | null;
  tokenExpiresAt: Date | null;
};

type RawProduct = {
  id?: number | string;
  sku?: string | null;
  // Tiny v3 chama o nome do produto de `descricao` (confirmado via /produtos).
  // Mantemos `nome` como fallback caso algum endpoint exporte com outro nome.
  descricao?: string | null;
  nome?: string | null;
  gtin?: string | null;
  situacao?: string | null; // 'A' (ativo) ou 'I' (inativo) — Tiny pattern
};

function productName(raw: RawProduct): string {
  return (raw.descricao ?? raw.nome ?? "").trim();
}

type ProductsPage = {
  itens?: RawProduct[];
  // API v3 não devolve total/paginacao no listing — só `itens`. Paginamos
  // até receber página vazia ou < PAGE_SIZE (última).
};

function isActive(p: RawProduct): boolean {
  // Quando situacao não vem, assume ativo (campo é opcional em algumas
  // respostas resumidas). Excluir só quando explicitamente 'I'.
  if (!p.situacao) return true;
  return p.situacao.toUpperCase() === "A";
}

async function setStatus(accountId: string, message: string | null) {
  await prisma.integrationAccount.update({
    where: { id: accountId },
    data: { lastSyncError: message },
  });
}

export type TinySyncResult = {
  upserted: number;
  deleted: number;
  total: number;
};

// Backfill completo. Pagina /produtos até esgotar, faz upsert dos vistos, e ao
// final apaga local todo produto que sumiu (não foi visto na varredura — Tiny
// já não tem mais). Idempotente: rodar de novo só re-upserta sem dano.
export async function syncAllTinyProducts(
  account: TinyAccount,
): Promise<TinySyncResult> {
  await setStatus(account.id, "Sincronizando produtos do Tiny…");

  const seenExternalIds = new Set<string>();
  let upserted = 0;
  let offset = 0;
  let page = 0;

  try {
    while (page < MAX_PAGES) {
      const data = await tinyFetch<ProductsPage>(
        account,
        `/produtos?offset=${offset}&limit=${PAGE_SIZE}`,
      );

      const items = data.itens ?? [];
      if (items.length === 0) break; // sem mais resultados

      await Promise.all(
        items.map((raw) => upsertProduct(account.id, raw, seenExternalIds)),
      );
      upserted += items.length;

      await setStatus(
        account.id,
        `Sincronizando produtos do Tiny… ${upserted} processados`,
      );

      // Última página: API retornou menos que o limite.
      if (items.length < PAGE_SIZE) break;
      offset += PAGE_SIZE;
      page++;
      // Throttle proativo entre páginas — abaixo do rate limit do Tiny.
      await sleep(PAGE_DELAY_MS);
    }

    // Hard-delete dos produtos que sumiram. Excluir paginadamente também pra
    // não estourar variáveis SQLite (limite IN é ~32k).
    const deleted = await deleteMissing(account.id, seenExternalIds);

    await prisma.integrationAccount.update({
      where: { id: account.id },
      data: { lastSyncAt: new Date(), lastSyncError: null },
    });

    return { upserted, deleted, total: seenExternalIds.size };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Erro desconhecido";
    await setStatus(account.id, `Falha no sync: ${msg}`);
    throw err;
  }
}

async function upsertProduct(
  accountId: string,
  raw: RawProduct,
  seen: Set<string>,
): Promise<void> {
  const externalId = raw.id != null ? String(raw.id) : "";
  if (!externalId) return;
  seen.add(externalId);

  const data = {
    accountId,
    externalId,
    sku: raw.sku ?? null,
    name: productName(raw),
    gtin: raw.gtin ?? null,
    active: isActive(raw),
    raw: JSON.stringify(raw),
    syncedAt: new Date(),
  };

  await prisma.tinyProduct.upsert({
    where: { accountId_externalId: { accountId, externalId } },
    create: data,
    update: data,
  });
}

async function deleteMissing(
  accountId: string,
  seen: Set<string>,
): Promise<number> {
  // Hard-delete em chunks de 500 pra evitar limite de variáveis SQLite.
  const local = await prisma.tinyProduct.findMany({
    where: { accountId },
    select: { externalId: true },
  });
  const toDelete = local
    .filter((p) => !seen.has(p.externalId))
    .map((p) => p.externalId);
  if (toDelete.length === 0) return 0;

  const CHUNK = 500;
  let deleted = 0;
  for (let i = 0; i < toDelete.length; i += CHUNK) {
    const slice = toDelete.slice(i, i + CHUNK);
    const res = await prisma.tinyProduct.deleteMany({
      where: { accountId, externalId: { in: slice } },
    });
    deleted += res.count;
  }
  return deleted;
}

// Upsert único de um produto vindo de webhook. Busca dados frescos via API
// pra garantir snapshot completo (o evento normalmente só traz o id).
export async function upsertTinyProductFromApi(
  account: TinyAccount,
  externalId: string,
): Promise<void> {
  type ProductDetail = { produto?: RawProduct } | RawProduct;
  const data = await tinyFetch<ProductDetail>(
    account,
    `/produtos/${encodeURIComponent(externalId)}`,
  );
  // Tiny pode retornar { produto: {...} } OU direto {...}. Cobre os dois.
  const raw =
    "produto" in (data as { produto?: RawProduct })
      ? ((data as { produto?: RawProduct }).produto ?? null)
      : (data as RawProduct);
  if (!raw || raw.id == null) {
    // Tiny respondeu sem corpo — interpreta como excluído.
    await deleteTinyProduct(account.id, externalId);
    return;
  }
  // Inativo no Tiny = remoção local, conforme regra de negócio.
  if (!isActive(raw)) {
    await deleteTinyProduct(account.id, externalId);
    return;
  }
  await prisma.tinyProduct.upsert({
    where: {
      accountId_externalId: { accountId: account.id, externalId },
    },
    create: {
      accountId: account.id,
      externalId,
      sku: raw.sku ?? null,
      name: productName(raw),
      gtin: raw.gtin ?? null,
      active: true,
      raw: JSON.stringify(raw),
    },
    update: {
      sku: raw.sku ?? null,
      name: productName(raw),
      gtin: raw.gtin ?? null,
      active: true,
      raw: JSON.stringify(raw),
      syncedAt: new Date(),
    },
  });
}

export async function deleteTinyProduct(
  accountId: string,
  externalId: string,
): Promise<void> {
  await prisma.tinyProduct.deleteMany({
    where: { accountId, externalId },
  });
}

// ---------- Estoque (Tiny v3 /estoque/{id}) ----------

// Resposta do `/estoque/{idProduto}`. Campos top-level (`saldo`, `reservado`,
// `disponivel`) já agregam apenas depósitos não marcados como `desconsiderar`.
// Usamos `disponivel` (= saldo - reservado, filtrado pelos depósitos válidos)
// como o valor de estoque que vai pro anúncio.
type StockResponse = {
  saldo?: number;
  reservado?: number;
  disponivel?: number;
};

export async function fetchProductStock(
  account: TinyAccount,
  externalId: string,
): Promise<number | null> {
  try {
    const data = await tinyFetch<StockResponse>(
      account,
      `/estoque/${encodeURIComponent(externalId)}`,
    );
    if (typeof data.disponivel === "number" && Number.isFinite(data.disponivel)) {
      return Math.max(0, Math.floor(data.disponivel));
    }
    if (typeof data.saldo === "number" && Number.isFinite(data.saldo)) {
      return Math.max(0, Math.floor(data.saldo));
    }
    return null;
  } catch (err) {
    console.warn(`[tiny-stock] /estoque/${externalId} falhou:`, err instanceof Error ? err.message : err);
    return null;
  }
}

export async function refreshStockForProduct(
  account: TinyAccount,
  externalId: string,
): Promise<{ stock: number | null; updated: boolean }> {
  const stock = await fetchProductStock(account, externalId);
  if (stock == null) return { stock: null, updated: false };
  const res = await prisma.tinyProduct.updateMany({
    where: { accountId: account.id, externalId },
    data: { stock, stockUpdatedAt: new Date() },
  });
  return { stock, updated: res.count > 0 };
}

// Backfill de estoque: itera todos TinyProducts ativos da conta e busca /estoque
// per produto. Throttle pra respeitar rate limit do Tiny (~120 req/min).
//
// Custo: ~4222 produtos × 500ms = ~35min. Roda em background via endpoint
// dedicado; status fica salvo em `lastSyncError` (textual) pra UI mostrar.
const STOCK_DELAY_MS = 500;

export async function syncAllTinyProductStocks(
  account: TinyAccount,
): Promise<{ updated: number; failed: number; total: number; skipped: number }> {
  await setStatus(account.id, "Sincronizando estoque do Tiny…");
  // Resumível: pula produtos cujo estoque foi atualizado nas últimas 24h
  // (seja por backfill anterior ou por webhook). Permite reiniciar o sync
  // se for interrompido sem reprocessar do zero.
  const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const products = await prisma.tinyProduct.findMany({
    where: {
      accountId: account.id,
      active: true,
      OR: [{ stockUpdatedAt: null }, { stockUpdatedAt: { lt: cutoff } }],
    },
    select: { externalId: true },
  });
  const totalAll = await prisma.tinyProduct.count({
    where: { accountId: account.id, active: true },
  });
  const skipped = totalAll - products.length;
  let updated = 0;
  let failed = 0;
  try {
    for (let i = 0; i < products.length; i++) {
      const p = products[i];
      const stock = await fetchProductStock(account, p.externalId);
      if (stock == null) {
        failed++;
      } else {
        await prisma.tinyProduct.updateMany({
          where: { accountId: account.id, externalId: p.externalId },
          data: { stock, stockUpdatedAt: new Date() },
        });
        updated++;
      }
      if (i % 25 === 0) {
        await setStatus(
          account.id,
          `Sincronizando estoque… ${i + 1}/${products.length}`,
        );
      }
      if (i < products.length - 1) await sleep(STOCK_DELAY_MS);
    }
    await prisma.integrationAccount.update({
      where: { id: account.id },
      data: { lastSyncError: null },
    });
    return { updated, failed, total: products.length, skipped };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Erro desconhecido";
    await setStatus(account.id, `Falha no sync de estoque: ${msg}`);
    throw err;
  }
}
