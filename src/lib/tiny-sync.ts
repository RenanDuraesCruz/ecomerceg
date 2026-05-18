import { prisma } from "@/lib/prisma";
import { tinyFetch } from "@/lib/tiny-fetch";

const PAGE_SIZE = 100; // Tiny v3 aceita até 100 por chamada
// Progresso é salvo no campo `lastSyncError` da `IntegrationAccount` como log
// textual ("Sincronizando 1240/5670…"). Não é erro de fato — quando termina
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
  nome?: string | null;
  gtin?: string | null;
  situacao?: string | null; // 'A' (ativo) ou 'I' (inativo) — Tiny pattern
};

type ProductsPage = {
  itens?: RawProduct[];
  paginacao?: {
    pagina?: number;
    limite?: number;
    total?: number;
  };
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
  let pagina = 1;
  let total = Infinity;

  try {
    while ((pagina - 1) * PAGE_SIZE < total) {
      const data = await tinyFetch<ProductsPage>(
        account,
        `/produtos?limite=${PAGE_SIZE}&pagina=${pagina}`,
      );

      const items = data.itens ?? [];
      total = data.paginacao?.total ?? items.length;
      if (items.length === 0) break;

      // Upsert em paralelo dentro da página — SQLite serializa writes, mas
      // reduz overhead de await sequencial. Limit prudente p/ evitar pool.
      await Promise.all(
        items.map((raw) => upsertProduct(account.id, raw, seenExternalIds)),
      );
      upserted += items.length;

      await setStatus(
        account.id,
        `Sincronizando produtos do Tiny… ${Math.min(upserted, total)}/${total}`,
      );

      if (items.length < PAGE_SIZE) break; // safety: short page = última
      pagina++;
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
    name: raw.nome ?? "",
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
      name: raw.nome ?? "",
      gtin: raw.gtin ?? null,
      active: true,
      raw: JSON.stringify(raw),
    },
    update: {
      sku: raw.sku ?? null,
      name: raw.nome ?? "",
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
