import { z } from "zod";

import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { requireSessionWith } from "@/lib/account-scope";
import type { ItemWarning } from "@/types/projects";

const PROJECT_TYPE = "PRODUTOS_NOVOS";

const itemSchema = z.object({
  sku: z.string().min(1).max(120),
  name: z.string().max(200).optional().default(""),
});

const bodySchema = z.union([
  itemSchema,
  z.object({ items: z.array(itemSchema).min(1).max(500) }),
]);

export async function POST(
  request: Request,
  ctx: RouteContext<"/api/produtos-novos/[id]/items">,
) {
  const session = await auth();
  const guard = await requireSessionWith(session, "editar_projetos");
  if (!guard.ok) return guard.response;

  const { id } = await ctx.params;
  const existing = await prisma.project.findUnique({
    where: { id },
    select: { id: true, accountId: true, type: true },
  });
  if (
    !existing ||
    existing.accountId !== guard.accountId ||
    existing.type !== PROJECT_TYPE
  ) {
    return Response.json({ error: "Projeto não encontrado." }, { status: 404 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "JSON inválido" }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: "Parâmetros inválidos" }, { status: 400 });
  }

  const rawItems = "items" in parsed.data ? parsed.data.items : [parsed.data];
  // Dedup SKU dentro do payload — se vier o mesmo SKU 2x, fica 1 (último nome).
  const bySku = new Map<string, { sku: string; name: string }>();
  for (const i of rawItems) {
    const sku = i.sku.trim();
    if (!sku) continue;
    bySku.set(sku, { sku, name: i.name?.trim() ?? "" });
  }
  const items = [...bySku.values()];
  if (items.length === 0) {
    return Response.json({ error: "Nenhum SKU informado." }, { status: 400 });
  }

  // Procura duplicatas em outros projetos + campanhas da Account ANTES do insert.
  const skus = items.map((i) => i.sku);
  const [projectCollisions, campaignCollisions] = await Promise.all([
    prisma.projectItem.findMany({
      where: {
        sku: { in: skus },
        projectId: { not: id },
        project: { accountId: guard.accountId, type: PROJECT_TYPE },
      },
      select: { sku: true, project: { select: { id: true, name: true } } },
    }),
    prisma.campaignItem.findMany({
      where: {
        sku: { in: skus },
        campaign: { accountId: guard.accountId },
      },
      select: { sku: true, campaign: { select: { id: true, name: true } } },
    }),
  ]);
  const warningsBySku = new Map<
    string,
    { kind: "project" | "campaign"; id: string; name: string }[]
  >();
  for (const c of projectCollisions) {
    const list = warningsBySku.get(c.sku) ?? [];
    list.push({ kind: "project", id: c.project.id, name: c.project.name });
    warningsBySku.set(c.sku, list);
  }
  for (const c of campaignCollisions) {
    const list = warningsBySku.get(c.sku) ?? [];
    list.push({ kind: "campaign", id: c.campaign.id, name: c.campaign.name });
    warningsBySku.set(c.sku, list);
  }

  // Filtra SKUs que já existem neste mesmo projeto — SQLite via driver adapter
  // não aceita skipDuplicates, então fazemos o dedup manualmente.
  const existingItems = await prisma.projectItem.findMany({
    where: { projectId: id, sku: { in: skus } },
    select: { sku: true },
  });
  const alreadyHere = new Set(existingItems.map((e) => e.sku));
  const toInsert = items.filter((i) => !alreadyHere.has(i.sku));

  // sortOrder: novos items entram no FIM da lista. Pega o maior atual + 1 e
  // vai incrementando. Reordenação manual via drag-and-drop sobrescreve depois.
  const maxRow = await prisma.projectItem.aggregate({
    where: { projectId: id },
    _max: { sortOrder: true },
  });
  let nextOrder = (maxRow._max.sortOrder ?? 0) + 1;

  const result =
    toInsert.length === 0
      ? { count: 0 }
      : await prisma.projectItem.createMany({
          data: toInsert.map((i) => ({
            projectId: id,
            sku: i.sku,
            name: i.name,
            sortOrder: nextOrder++,
          })),
        });

  const warnings: ItemWarning[] = [];
  for (const [sku, otherProjects] of warningsBySku) {
    warnings.push({ sku, otherProjects });
  }

  return Response.json({ created: result.count, warnings });
}
