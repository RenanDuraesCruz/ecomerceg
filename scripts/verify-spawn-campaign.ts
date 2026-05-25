// Script de verificação dev — pré-multi-tenancy, cria Project/Campaign sem
// accountId. Foi rodado antes da migration #1 do multi-user. Mantido pra
// referência; precisa ser atualizado pra setar accountId antes de re-executar.
// @ts-nocheck
import "dotenv/config";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaClient } from "../src/generated/prisma/client";

/**
 * Verificação end-to-end do fluxo Spawn Campaign + Split + Move + Status Sync.
 *
 * Espelha a lógica das rotas HTTP (`/api/produtos-novos/[id]/spawn-campaign`,
 * `/api/produtos-novos/[id]/items/[itemId]/move`, PATCH `/api/campaigns/[id]`)
 * direto via Prisma. Handlers são wrappers finos sobre estas operações.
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

async function findDemoUser(prisma: PrismaClient): Promise<string> {
  const user = await prisma.user.findUnique({
    where: { email: "demo@ecomerceg.app" },
    select: { id: true },
  });
  if (!user) throw new Error("Usuário demo não encontrado.");
  return user.id;
}

async function cleanup(prisma: PrismaClient, userId: string) {
  // Apaga campanhas de teste + projetos de teste (cascateia items/logs).
  await prisma.campaign.deleteMany({
    where: { userId, name: { in: ["Camp A", "Camp B", "Camp C"] } },
  });
  // Filhos primeiro (parent SetNull já desconectaria, mas mantemos deleção explícita).
  const testProjects = await prisma.project.findMany({
    where: {
      userId,
      type: PROJECT_TYPE,
      OR: [{ name: "Pai" }, { name: { startsWith: "Pai #" } }],
    },
    select: { id: true },
  });
  if (testProjects.length > 0) {
    await prisma.project.deleteMany({
      where: { id: { in: testProjects.map((p) => p.id) } },
    });
  }
}

async function createProject(
  prisma: PrismaClient,
  userId: string,
  name: string,
) {
  return prisma.project.create({
    data: {
      userId,
      type: PROJECT_TYPE,
      name,
      status: "em_aberto",
      statusLogs: { create: { status: "em_aberto" } },
    },
    select: { id: true, name: true, status: true },
  });
}

async function addItems(
  prisma: PrismaClient,
  projectId: string,
  items: { sku: string; name: string }[],
) {
  await prisma.projectItem.createMany({
    data: items.map((i) => ({ projectId, sku: i.sku, name: i.name })),
  });
}

/**
 * Espelha POST /spawn-campaign. willSplit é decidido pela proporção de SKUs.
 */
async function spawnCampaign(
  prisma: PrismaClient,
  userId: string,
  parentId: string,
  itemIds: string[],
  campaignName: string,
  itemsWithPrice: { projectItemId: string; salePrice: number; title: string }[],
) {
  const parent = await prisma.project.findUniqueOrThrow({
    where: { id: parentId },
    select: {
      id: true,
      name: true,
      status: true,
      _count: { select: { items: true, children: true } },
    },
  });
  const totalItems = parent._count.items;
  const willSplit = itemIds.length < totalItems;

  const items = await prisma.projectItem.findMany({
    where: { id: { in: itemIds }, projectId: parent.id },
    select: { id: true, sku: true, name: true },
  });
  const skuByProjectItemId = new Map(items.map((i) => [i.id, i.sku] as const));

  return prisma.$transaction(async (tx) => {
    let targetProjectId = parent.id;

    if (willSplit) {
      const seq = parent._count.children + 2;
      const child = await tx.project.create({
        data: {
          userId,
          type: PROJECT_TYPE,
          name: `${parent.name} #${seq}`,
          status: "em_andamento",
          parentProjectId: parent.id,
          statusLogs: { create: { status: "em_andamento" } },
        },
        select: { id: true },
      });
      await tx.projectItem.updateMany({
        where: { id: { in: itemIds }, projectId: parent.id },
        data: { projectId: child.id },
      });
      targetProjectId = child.id;
    } else if (parent.status !== "em_andamento") {
      await tx.project.update({
        where: { id: parent.id },
        data: { status: "em_andamento", statusChangedAt: new Date() },
      });
      await tx.projectStatusLog.create({
        data: { projectId: parent.id, status: "em_andamento" },
      });
    }

    const campaign = await tx.campaign.create({
      data: {
        userId,
        name: campaignName,
        status: "em_andamento",
        startDate: new Date(),
        projectId: targetProjectId,
        items: {
          create: itemsWithPrice.map((ci) => ({
            sku: skuByProjectItemId.get(ci.projectItemId)!,
            title: ci.title,
            salePrice: ci.salePrice,
          })),
        },
        statusLogs: { create: { status: "em_andamento" } },
      },
      select: { id: true },
    });

    return { campaignId: campaign.id, projectId: targetProjectId };
  });
}

async function moveItem(
  prisma: PrismaClient,
  itemId: string,
  destinationProjectId: string,
) {
  const item = await prisma.projectItem.findUniqueOrThrow({
    where: { id: itemId },
    select: { id: true, sku: true, name: true },
  });
  const linkedCampaign = await prisma.campaign.findFirst({
    where: {
      projectId: destinationProjectId,
      status: { notIn: ["finalizada"] },
    },
    select: {
      id: true,
      items: { where: { sku: item.sku }, select: { id: true } },
    },
  });
  return prisma.$transaction(async (tx) => {
    await tx.projectItem.update({
      where: { id: item.id },
      data: { projectId: destinationProjectId },
    });
    let addedToCampaign = false;
    if (linkedCampaign && linkedCampaign.items.length === 0) {
      await tx.campaignItem.create({
        data: {
          campaignId: linkedCampaign.id,
          sku: item.sku,
          title: item.name || item.sku,
          salePrice: 0,
        },
      });
      addedToCampaign = true;
    }
    return { addedToCampaign, campaignId: linkedCampaign?.id ?? null };
  });
}

/**
 * Espelha PATCH /api/campaigns/[id] focado na lógica de sync de status.
 */
async function patchCampaignStatus(
  prisma: PrismaClient,
  campaignId: string,
  newStatus: string,
) {
  const existing = await prisma.campaign.findUniqueOrThrow({
    where: { id: campaignId },
    select: { id: true, status: true, projectId: true },
  });
  const statusChanged = existing.status !== newStatus;
  const FINISH_TRIGGERS = new Set(["revisao", "finalizada"]);
  await prisma.$transaction(async (tx) => {
    await tx.campaign.update({
      where: { id: campaignId },
      data: { status: newStatus, statusChangedAt: new Date() },
    });
    if (statusChanged) {
      await tx.campaignStatusLog.create({
        data: { campaignId, status: newStatus },
      });
      if (FINISH_TRIGGERS.has(newStatus) && existing.projectId) {
        const linked = await tx.project.findUnique({
          where: { id: existing.projectId },
          select: { status: true },
        });
        if (linked && linked.status !== "finalizada") {
          await tx.project.update({
            where: { id: existing.projectId },
            data: { status: "finalizada", statusChangedAt: new Date() },
          });
          await tx.projectStatusLog.create({
            data: { projectId: existing.projectId, status: "finalizada" },
          });
        }
      }
    }
  });
}

async function main() {
  const prisma = new PrismaClient({
    adapter: new PrismaBetterSqlite3({ url: rawUrl() }),
  });

  console.log("Verificação Spawn Campaign\n");

  const userId = await findDemoUser(prisma);
  await cleanup(prisma, userId);

  console.log("Passo 1 — Cria projeto 'Pai' com 10 SKUs");
  const parent = await createProject(prisma, userId, "Pai");
  const skus = Array.from({ length: 10 }, (_, i) => ({
    sku: `SKU-${i + 1}`,
    name: `Produto ${i + 1}`,
  }));
  await addItems(prisma, parent.id, skus);
  const parentItems = await prisma.projectItem.findMany({
    where: { projectId: parent.id },
    orderBy: { sku: "asc" },
    select: { id: true, sku: true },
  });
  assert("10 items criados", parentItems.length === 10);

  console.log("\nPasso 2 — Spawn 'Camp A' com 3 SKUs (split)");
  const selectionA = parentItems.slice(0, 3);
  const r1 = await spawnCampaign(
    prisma,
    userId,
    parent.id,
    selectionA.map((i) => i.id),
    "Camp A",
    selectionA.map((i) => ({
      projectItemId: i.id,
      salePrice: 100,
      title: `Title ${i.sku}`,
    })),
  );
  const child1 = await prisma.project.findUniqueOrThrow({
    where: { id: r1.projectId },
    select: {
      id: true,
      name: true,
      status: true,
      parentProjectId: true,
      _count: { select: { items: true } },
    },
  });
  assert("sub-projeto criado", child1.parentProjectId === parent.id);
  assert("nome do sub é 'Pai #2'", child1.name === "Pai #2");
  assert("sub em em_andamento", child1.status === "em_andamento");
  assert("sub com 3 items", child1._count.items === 3);

  const parentAfter1 = await prisma.project.findUniqueOrThrow({
    where: { id: parent.id },
    select: { status: true, _count: { select: { items: true } } },
  });
  assert("pai mantém em_aberto", parentAfter1.status === "em_aberto");
  assert("pai com 7 items", parentAfter1._count.items === 7);

  const campA = await prisma.campaign.findUniqueOrThrow({
    where: { id: r1.campaignId },
    select: {
      projectId: true,
      status: true,
      _count: { select: { items: true } },
      statusLogs: true,
    },
  });
  assert("Camp A linkada ao sub", campA.projectId === child1.id);
  assert("Camp A em_andamento", campA.status === "em_andamento");
  assert("Camp A com 3 items", campA._count.items === 3);
  assert("Camp A com statusLog inicial", campA.statusLogs.length === 1);

  console.log("\nPasso 3 — Spawn 'Camp B' com 4 dos 7 SKUs restantes");
  const remaining = await prisma.projectItem.findMany({
    where: { projectId: parent.id },
    orderBy: { sku: "asc" },
    select: { id: true, sku: true },
  });
  const selectionB = remaining.slice(0, 4);
  const r2 = await spawnCampaign(
    prisma,
    userId,
    parent.id,
    selectionB.map((i) => i.id),
    "Camp B",
    selectionB.map((i) => ({
      projectItemId: i.id,
      salePrice: 50,
      title: `Title ${i.sku}`,
    })),
  );
  const child2 = await prisma.project.findUniqueOrThrow({
    where: { id: r2.projectId },
    select: {
      name: true,
      parentProjectId: true,
      _count: { select: { items: true } },
    },
  });
  assert("sub #3 criado", child2.name === "Pai #3");
  assert("sub #3 com 4 items", child2._count.items === 4);

  const parentAfter2 = await prisma.project.findUniqueOrThrow({
    where: { id: parent.id },
    select: { _count: { select: { items: true } } },
  });
  assert("pai com 3 items", parentAfter2._count.items === 3);

  console.log("\nPasso 4 — Mover 1 SKU do pai pra 'Pai #2' (campanha linkada)");
  const movableItems = await prisma.projectItem.findMany({
    where: { projectId: parent.id },
    take: 1,
    select: { id: true, sku: true },
  });
  const moveResult = await moveItem(prisma, movableItems[0].id, child1.id);
  assert("addedToCampaign = true", moveResult.addedToCampaign === true);
  assert("campaignId retornado", moveResult.campaignId === r1.campaignId);

  const child1AfterMove = await prisma.project.findUniqueOrThrow({
    where: { id: child1.id },
    select: { _count: { select: { items: true } } },
  });
  assert("sub #2 ficou com 4 items", child1AfterMove._count.items === 4);

  const campAItemsAfterMove = await prisma.campaign.findUniqueOrThrow({
    where: { id: r1.campaignId },
    select: { _count: { select: { items: true } } },
  });
  assert("Camp A ficou com 4 items", campAItemsAfterMove._count.items === 4);

  console.log("\nPasso 5 — PATCH Camp A pra 'revisao' (deve finalizar sub #2)");
  await patchCampaignStatus(prisma, r1.campaignId, "revisao");
  const child1Final = await prisma.project.findUniqueOrThrow({
    where: { id: child1.id },
    select: {
      status: true,
      statusLogs: { orderBy: { enteredAt: "asc" }, select: { status: true } },
    },
  });
  assert("sub #2 finalizada", child1Final.status === "finalizada");
  assert(
    "statusLog do sub #2: em_andamento → finalizada",
    child1Final.statusLogs.length === 2 &&
      child1Final.statusLogs[0].status === "em_andamento" &&
      child1Final.statusLogs[1].status === "finalizada",
  );

  const campARevisao = await prisma.campaign.findUniqueOrThrow({
    where: { id: r1.campaignId },
    select: { status: true },
  });
  assert("Camp A continua em revisao", campARevisao.status === "revisao");

  console.log("\nPasso 6 — PATCH Camp A pra 'finalizada' (idempotente)");
  await patchCampaignStatus(prisma, r1.campaignId, "finalizada");
  const child1Idem = await prisma.project.findUniqueOrThrow({
    where: { id: child1.id },
    select: {
      status: true,
      statusLogs: true,
    },
  });
  assert("sub #2 continua finalizada", child1Idem.status === "finalizada");
  assert(
    "statusLog do sub #2 não duplicou (ainda 2 entries)",
    child1Idem.statusLogs.length === 2,
  );

  console.log("\nPasso 7 — Spawn com 100% dos SKUs do pai (sem split)");
  const remainingFinal = await prisma.projectItem.findMany({
    where: { projectId: parent.id },
    select: { id: true, sku: true },
  });
  // Restam 2 items no pai (3 iniciais - 1 movido).
  assert("pai com 2 items pra spawn 100%", remainingFinal.length === 2);
  const r3 = await spawnCampaign(
    prisma,
    userId,
    parent.id,
    remainingFinal.map((i) => i.id),
    "Camp C",
    remainingFinal.map((i) => ({
      projectItemId: i.id,
      salePrice: 200,
      title: `Title ${i.sku}`,
    })),
  );
  assert("Camp C aponta pro pai (sem split)", r3.projectId === parent.id);
  const parentAfterFull = await prisma.project.findUniqueOrThrow({
    where: { id: parent.id },
    select: {
      status: true,
      _count: { select: { items: true, children: true } },
      statusLogs: { orderBy: { enteredAt: "asc" }, select: { status: true } },
    },
  });
  assert("pai foi pra em_andamento", parentAfterFull.status === "em_andamento");
  assert("pai mantém 2 items", parentAfterFull._count.items === 2);
  assert("pai continua com 2 children (não criou novo)", parentAfterFull._count.children === 2);
  assert(
    "statusLog do pai: em_aberto → em_andamento",
    parentAfterFull.statusLogs.length === 2 &&
      parentAfterFull.statusLogs[1].status === "em_andamento",
  );

  await cleanup(prisma, userId);
  console.log("\nLimpeza feita.\n");
  console.log("───────────────");
  console.log(`Resultado: ${passed} OK, ${failed} falhas`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
