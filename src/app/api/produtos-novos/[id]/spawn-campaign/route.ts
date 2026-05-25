import { z } from "zod";

import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { requireSessionWith } from "@/lib/account-scope";

const PROJECT_TYPE = "PRODUTOS_NOVOS";

const itemSchema = z.object({
  projectItemId: z.string().min(1),
  title: z.string().min(1).max(200),
  salePrice: z.number().nonnegative(),
  promoPrice: z.number().nonnegative().nullable().optional(),
  cost: z.number().nonnegative().nullable().optional(),
  description: z.string().max(2000).nullable().optional(),
});

const bodySchema = z.object({
  itemIds: z.array(z.string()).min(1).max(500),
  campaign: z.object({
    name: z.string().min(1).max(120),
    productFamily: z.string().max(120).nullable().optional(),
    startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
    notes: z.string().max(4000).nullable().optional(),
    sellerIds: z.array(z.string()).default([]),
    items: z.array(itemSchema).min(1).max(500),
  }),
});

function parseDateKey(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

export async function POST(
  request: Request,
  ctx: RouteContext<"/api/produtos-novos/[id]/spawn-campaign">,
) {
  const session = await auth();
  const guard = await requireSessionWith(session, "criar_campanha");
  if (!guard.ok) return guard.response;

  const { id } = await ctx.params;
  const parent = await prisma.project.findUnique({
    where: { id },
    select: {
      id: true,
      accountId: true,
      type: true,
      name: true,
      status: true,
      _count: { select: { items: true, children: true } },
    },
  });
  if (
    !parent ||
    parent.accountId !== guard.accountId ||
    parent.type !== PROJECT_TYPE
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

  const itemIds = [...new Set(parsed.data.itemIds)];
  // Validar que todos os items pertencem ao projeto pai.
  const items = await prisma.projectItem.findMany({
    where: { id: { in: itemIds }, projectId: parent.id },
    select: { id: true, sku: true, name: true },
  });
  if (items.length !== itemIds.length) {
    return Response.json(
      { error: "SKU inválido na seleção." },
      { status: 400 },
    );
  }
  const totalItems = parent._count.items;
  if (totalItems === 0) {
    return Response.json(
      { error: "Projeto sem SKUs pra spawn." },
      { status: 400 },
    );
  }
  if (itemIds.length > totalItems) {
    return Response.json(
      { error: "Mais SKUs selecionados do que existem no projeto." },
      { status: 400 },
    );
  }

  // Cada campaignItem deve referenciar um projectItemId da seleção.
  const projectItemIdSet = new Set(items.map((i) => i.id));
  const skuByProjectItemId = new Map(items.map((i) => [i.id, i.sku] as const));
  for (const ci of parsed.data.campaign.items) {
    if (!projectItemIdSet.has(ci.projectItemId)) {
      return Response.json(
        { error: "Preço informado para SKU não selecionado." },
        { status: 400 },
      );
    }
  }
  // Cada SKU selecionado deve ter preço informado.
  const pricedProjectItemIds = new Set(
    parsed.data.campaign.items.map((i) => i.projectItemId),
  );
  for (const id of itemIds) {
    if (!pricedProjectItemIds.has(id)) {
      return Response.json(
        { error: "Falta preço de venda em algum SKU selecionado." },
        { status: 400 },
      );
    }
  }

  // Validar sellerIds (mesmo padrão de /api/campaigns POST).
  if (parsed.data.campaign.sellerIds.length > 0) {
    const found = await prisma.seller.findMany({
      where: {
        id: { in: parsed.data.campaign.sellerIds },
        accountId: guard.accountId,
        active: true,
      },
      select: { id: true },
    });
    if (found.length !== parsed.data.campaign.sellerIds.length) {
      return Response.json(
        { error: "Vendedor inválido na lista." },
        { status: 400 },
      );
    }
  }

  const startDate = parseDateKey(parsed.data.campaign.startDate);
  const endDate = parsed.data.campaign.endDate
    ? parseDateKey(parsed.data.campaign.endDate)
    : null;
  if (endDate && endDate < startDate) {
    return Response.json(
      { error: "Data fim antes da data início." },
      { status: 400 },
    );
  }

  const willSplit = itemIds.length < totalItems;
  const campaignName = parsed.data.campaign.name.trim();

  try {
    const result = await prisma.$transaction(async (tx) => {
      let targetProjectId = parent.id;
      let targetProjectName = parent.name;

      if (willSplit) {
        // Numeração: count(children) + 2. Primeiro filho é #2 (pai é implicito #1).
        const seq = parent._count.children + 2;
        const childName = `${parent.name} #${seq}`;
        const child = await tx.project.create({
          data: {
            userId: guard.userId,
            accountId: guard.accountId,
            type: PROJECT_TYPE,
            name: childName,
            status: "em_andamento",
            parentProjectId: parent.id,
            statusLogs: {
              create: {
                status: "em_andamento",
                note: `Iniciado pela campanha ${campaignName}`,
              },
            },
          },
          select: { id: true },
        });
        await tx.projectItem.updateMany({
          where: { id: { in: itemIds }, projectId: parent.id },
          data: { projectId: child.id },
        });
        targetProjectId = child.id;
        targetProjectName = childName;
      } else if (parent.status !== "em_andamento") {
        // Sem split: pai vira em_andamento (se ainda não estiver).
        await tx.project.update({
          where: { id: parent.id },
          data: { status: "em_andamento", statusChangedAt: new Date() },
        });
        await tx.projectStatusLog.create({
          data: {
            projectId: parent.id,
            status: "em_andamento",
            note: `Iniciado pela campanha ${campaignName}`,
          },
        });
      }

      const campaign = await tx.campaign.create({
        data: {
          userId: guard.userId,
          accountId: guard.accountId,
          name: campaignName,
          productFamily: parsed.data.campaign.productFamily?.trim() || null,
          status: "em_andamento",
          startDate,
          endDate,
          notes: parsed.data.campaign.notes?.trim() || null,
          projectId: targetProjectId,
          sellers: {
            create: parsed.data.campaign.sellerIds.map((sellerId) => ({ sellerId })),
          },
          items: {
            create: parsed.data.campaign.items.map((ci) => ({
              projectItemId: ci.projectItemId,
              sku: skuByProjectItemId.get(ci.projectItemId)!,
              title: ci.title.trim(),
              description: ci.description?.trim() || null,
              salePrice: ci.salePrice,
              promoPrice: ci.promoPrice ?? null,
              cost: ci.cost ?? null,
            })),
          },
          statusLogs: {
            create: {
              status: "em_andamento",
              note: `Criada a partir do projeto ${targetProjectName}`,
            },
          },
        },
        select: { id: true },
      });

      return { campaignId: campaign.id, projectId: targetProjectId };
    });

    return Response.json({
      campaign: { id: result.campaignId },
      project: { id: result.projectId },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erro inesperado";
    if (message.includes("Unique") || message.includes("UNIQUE")) {
      return Response.json(
        { error: "Conflito de nome — já existe projeto/campanha com esse nome." },
        { status: 409 },
      );
    }
    return Response.json({ error: message }, { status: 500 });
  }
}
