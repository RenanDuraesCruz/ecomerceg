// Script de verificação dev — pré-multi-tenancy, cria Project/Campaign sem
// accountId. Foi rodado antes da migration #1 do multi-user. Mantido pra
// referência; precisa ser atualizado pra setar accountId antes de re-executar.
// @ts-nocheck
import "dotenv/config";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaClient } from "../src/generated/prisma/client";

/**
 * Verificação end-to-end do fluxo Produtos Novos.
 *
 * Replica a lógica das rotas HTTP (`/api/produtos-novos/**`) diretamente via
 * Prisma — os handlers são wrappers finos sobre estas operações, então testar
 * a camada de dados cobre o caminho crítico (transações, cascata, dedup).
 */

const PROJECT_TYPE = "PRODUTOS_NOVOS";

let passed = 0;
let failed = 0;

function rawUrl(): string {
  const url = process.env.DATABASE_URL ?? "file:./dev.db";
  return url.startsWith("file:") ? url.slice(5) : url;
}

function assert(label: string, cond: boolean, extra?: string): void {
  if (cond) {
    console.log(`  ✓ ${label}`);
    passed++;
  } else {
    console.log(`  ✗ ${label}${extra ? ` — ${extra}` : ""}`);
    failed++;
  }
}

async function findOrCreateDemoUser(prisma: PrismaClient): Promise<string> {
  const user = await prisma.user.findUnique({
    where: { email: "demo@ecomerceg.app" },
    select: { id: true },
  });
  if (!user) throw new Error("Usuário demo não encontrado. Rode `npx prisma db seed`.");
  return user.id;
}

async function cleanupProjects(prisma: PrismaClient, userId: string, names: string[]) {
  await prisma.project.deleteMany({
    where: { userId, type: PROJECT_TYPE, name: { in: names } },
  });
}

async function createProject(prisma: PrismaClient, userId: string, name: string) {
  // Espelha POST /api/produtos-novos: cria projeto + primeira entry do status log.
  return prisma.project.create({
    data: {
      userId,
      type: PROJECT_TYPE,
      name,
      status: "em_aberto",
      statusLogs: { create: { status: "em_aberto" } },
    },
    select: { id: true, name: true, createdAt: true, status: true, statusChangedAt: true },
  });
}

async function addItems(
  prisma: PrismaClient,
  userId: string,
  projectId: string,
  items: { sku: string; name: string }[],
) {
  // Espelha POST /api/produtos-novos/[id]/items: dedup payload, busca colisões
  // cross-project, faz createMany com skipDuplicates.
  const bySku = new Map<string, { sku: string; name: string }>();
  for (const i of items) {
    const sku = i.sku.trim();
    if (!sku) continue;
    bySku.set(sku, { sku, name: i.name.trim() });
  }
  const unique = [...bySku.values()];
  const skus = unique.map((i) => i.sku);

  const collisions = await prisma.projectItem.findMany({
    where: {
      sku: { in: skus },
      projectId: { not: projectId },
      project: { userId, type: PROJECT_TYPE },
    },
    select: { sku: true, project: { select: { id: true, name: true } } },
  });
  const warningsBySku = new Map<string, { id: string; name: string }[]>();
  for (const c of collisions) {
    const list = warningsBySku.get(c.sku) ?? [];
    list.push({ id: c.project.id, name: c.project.name });
    warningsBySku.set(c.sku, list);
  }

  // SQLite via driver adapter não aceita skipDuplicates — filtra na mão.
  const existing = await prisma.projectItem.findMany({
    where: { projectId, sku: { in: skus } },
    select: { sku: true },
  });
  const alreadyHere = new Set(existing.map((e) => e.sku));
  const toInsert = unique.filter((i) => !alreadyHere.has(i.sku));

  const result =
    toInsert.length === 0
      ? { count: 0 }
      : await prisma.projectItem.createMany({
          data: toInsert.map((i) => ({ projectId, sku: i.sku, name: i.name })),
        });

  return {
    created: result.count,
    warnings: [...warningsBySku].map(([sku, otherProjects]) => ({ sku, otherProjects })),
  };
}

async function patchStatus(
  prisma: PrismaClient,
  projectId: string,
  newStatus: string,
) {
  // Espelha PATCH /api/produtos-novos/[id] com status: transação update + log.
  await prisma.$transaction(async (tx) => {
    await tx.project.update({
      where: { id: projectId },
      data: { status: newStatus, statusChangedAt: new Date() },
    });
    await tx.projectStatusLog.create({
      data: { projectId, status: newStatus },
    });
  });
}

async function main() {
  const prisma = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url: rawUrl() }) });

  console.log("Verificação Produtos Novos\n");

  const userId = await findOrCreateDemoUser(prisma);

  // Idempotência — limpa qualquer run anterior.
  await cleanupProjects(prisma, userId, ["Teste A", "Teste B"]);

  console.log("Passo 1 — Cria projeto 'Teste A'");
  const a = await createProject(prisma, userId, "Teste A");
  assert("projeto criado", !!a.id);
  assert("status inicial em_aberto", a.status === "em_aberto");
  const aLogs = await prisma.projectStatusLog.findMany({
    where: { projectId: a.id },
    orderBy: { enteredAt: "asc" },
  });
  assert("statusLog inicial criado", aLogs.length === 1 && aLogs[0].status === "em_aberto");

  console.log("\nPasso 2 — Adiciona SKUs ABC-1, ABC-2 em Teste A");
  const r1 = await addItems(prisma, userId, a.id, [
    { sku: "ABC-1", name: "Produto A1" },
    { sku: "ABC-2", name: "Produto A2" },
  ]);
  assert("created=2", r1.created === 2);
  assert("sem warnings (primeiro projeto)", r1.warnings.length === 0);

  console.log("\nPasso 3 — Cria projeto 'Teste B' e adiciona ABC-1 (duplicado)");
  const b = await createProject(prisma, userId, "Teste B");
  const r2 = await addItems(prisma, userId, b.id, [{ sku: "ABC-1", name: "Produto B1" }]);
  assert("inserido em Teste B (created=1)", r2.created === 1);
  assert("warning para ABC-1", r2.warnings.length === 1 && r2.warnings[0].sku === "ABC-1");
  assert(
    "warning aponta para Teste A",
    r2.warnings[0]?.otherProjects.some((p) => p.name === "Teste A") === true,
  );

  console.log("\nPasso 4 — Tenta inserir ABC-1 de novo em Teste B");
  const r3 = await addItems(prisma, userId, b.id, [{ sku: "ABC-1", name: "qualquer" }]);
  assert("created=0 (já existe no mesmo projeto)", r3.created === 0);
  assert(
    "warning continua apontando para Teste A",
    r3.warnings[0]?.otherProjects.some((p) => p.name === "Teste A") === true,
  );

  console.log("\nPasso 5 — Muda status de Teste B pra em_andamento");
  await patchStatus(prisma, b.id, "em_andamento");
  const bAfter = await prisma.project.findUnique({
    where: { id: b.id },
    include: { statusLogs: { orderBy: { enteredAt: "asc" } } },
  });
  assert("status persistido", bAfter?.status === "em_andamento");
  assert("statusChangedAt atualizado", (bAfter?.statusChangedAt.getTime() ?? 0) > b.statusChangedAt.getTime());
  assert("statusLog tem 2 entries", (bAfter?.statusLogs.length ?? 0) === 2);
  assert(
    "ordem dos logs: em_aberto → em_andamento",
    bAfter?.statusLogs[0].status === "em_aberto" &&
      bAfter?.statusLogs[1].status === "em_andamento",
  );

  console.log("\nPasso 6 — Verifica 'Também em' (cross-project lookup)");
  // SKU ABC-1 está em A e B. Visto de B, deve listar A.
  const bItems = await prisma.projectItem.findMany({
    where: { projectId: b.id },
    select: { sku: true },
  });
  const skusInB = bItems.map((i) => i.sku);
  const alsoIn = await prisma.projectItem.findMany({
    where: {
      sku: { in: skusInB },
      projectId: { not: b.id },
      project: { userId, type: PROJECT_TYPE },
    },
    select: { sku: true, project: { select: { name: true } } },
  });
  assert("ABC-1 também em Teste A", alsoIn.some((x) => x.sku === "ABC-1" && x.project.name === "Teste A"));

  console.log("\nPasso 7 — Deleta Teste A (cascade)");
  const aItemsBefore = await prisma.projectItem.count({ where: { projectId: a.id } });
  const aLogsBefore = await prisma.projectStatusLog.count({ where: { projectId: a.id } });
  await prisma.project.delete({ where: { id: a.id } });
  const aItemsAfter = await prisma.projectItem.count({ where: { projectId: a.id } });
  const aLogsAfter = await prisma.projectStatusLog.count({ where: { projectId: a.id } });
  assert("itens de A removidos (cascade)", aItemsBefore > 0 && aItemsAfter === 0);
  assert("logs de A removidos (cascade)", aLogsBefore > 0 && aLogsAfter === 0);

  // ABC-1 em B não deve mais ter "também em" Teste A
  const alsoInAfter = await prisma.projectItem.findMany({
    where: {
      sku: "ABC-1",
      projectId: { not: b.id },
      project: { userId, type: PROJECT_TYPE },
    },
  });
  assert("ABC-1 não tem mais 'também em' após deletar A", alsoInAfter.length === 0);

  console.log("\nPasso 8 — Unique constraint dentro do mesmo projeto");
  let uniqueError = false;
  try {
    await prisma.projectItem.create({
      data: { projectId: b.id, sku: "ABC-1", name: "duplicado" },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "";
    uniqueError = message.includes("Unique") || message.includes("UNIQUE");
  }
  assert("create direto duplicado dispara unique error", uniqueError);

  console.log("\nPasso 9 — Unique constraint de nome de projeto (userId, type, name)");
  let nameError = false;
  try {
    await prisma.project.create({
      data: { userId, type: PROJECT_TYPE, name: "Teste B", status: "em_aberto" },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "";
    nameError = message.includes("Unique") || message.includes("UNIQUE");
  }
  assert("criar projeto com mesmo nome dispara unique error", nameError);

  // Cleanup final
  await cleanupProjects(prisma, userId, ["Teste A", "Teste B"]);
  console.log("\nLimpeza feita.\n");

  console.log("───────────────");
  console.log(`Resultado: ${passed} OK, ${failed} falhas`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
