import { z } from "zod";

import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { isSellerRestricted, requireSessionWith } from "@/lib/account-scope";
import { CAMPAIGN_STATUSES } from "@/lib/campaigns";

const itemInputSchema = z.object({
  // id opcional: quando vem, identifica um CampaignItem existente (preservar
  // o registro + CampaignItemAds vinculados). Sem id = criar novo.
  id: z.string().optional(),
  sku: z.string().min(1).max(120),
  title: z.string().min(1).max(200),
  description: z.string().max(2000).optional().nullable(),
  salePrice: z.number().nonnegative(),
  promoPrice: z.number().nonnegative().optional().nullable(),
  cost: z.number().nonnegative().optional().nullable(),
  // Estoque (available_quantity no ML). Default 1; mínimo 1.
  availableQuantity: z.number().int().min(1).optional(),
});

const patchSchema = z.object({
  name: z.string().min(1).max(120).optional(),
  productFamily: z.string().max(120).optional().nullable(),
  status: z.enum(CAMPAIGN_STATUSES).optional(),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  notes: z.string().max(4000).optional().nullable(),
  sellerIds: z.array(z.string()).optional(),
  items: z.array(itemInputSchema).optional(),
  lastAnalyzedAt: z.string().optional().nullable(),
});

function parseDateKey(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

export async function GET(_request: Request, ctx: RouteContext<"/api/campaigns/[id]">) {
  const session = await auth();
  const guard = await requireSessionWith(session, "ver_campanhas");
  if (!guard.ok) return guard.response;

  const { id } = await ctx.params;
  const c = await prisma.campaign.findUnique({
    where: { id },
    include: {
      sellers: { include: { seller: { select: { id: true, name: true, active: true } } } },
      items: {
        orderBy: { createdAt: "asc" },
        include: {
          projectItem: { select: { id: true, sku: true, name: true } },
        },
      },
      statusLogs: {
        orderBy: { enteredAt: "asc" },
        select: { id: true, status: true, enteredAt: true, note: true },
      },
      project: {
        select: {
          id: true,
          name: true,
          parentProjectId: true,
          parent: { select: { id: true, name: true } },
          children: {
            orderBy: { createdAt: "asc" },
            select: { id: true, name: true },
          },
        },
      },
    },
  });
  if (!c || c.accountId !== guard.accountId) {
    return Response.json({ error: "Campanha não encontrada." }, { status: 404 });
  }
  // Restrito ao próprio vendedor: usuário só pode ver campanhas onde está
  // na lista de sellers.
  if (isSellerRestricted(guard.user)) {
    const linked = guard.user.linkedSellerId;
    if (!linked || !c.sellers.some((s) => s.seller.id === linked)) {
      return Response.json({ error: "Campanha não encontrada." }, { status: 404 });
    }
  }

  return Response.json({
    campaign: {
      id: c.id,
      name: c.name,
      productFamily: c.productFamily,
      status: c.status,
      startDate: c.startDate.toISOString().slice(0, 10),
      endDate: c.endDate?.toISOString().slice(0, 10) ?? null,
      lastAnalyzedAt: c.lastAnalyzedAt?.toISOString() ?? null,
      notes: c.notes,
      projectId: c.projectId,
      sellers: c.sellers.map((s) => ({
        id: s.seller.id,
        name: s.seller.name,
        active: s.seller.active,
      })),
      // Quando linkado a ProjectItem, sku/title vêm refletidos do projeto.
      // Sem link, usa snapshot do CampaignItem (legacy).
      items: c.items.map((i) => ({
        id: i.id,
        projectItemId: i.projectItemId,
        sku: i.projectItem?.sku ?? i.sku,
        title: i.projectItem?.name || i.title,
        description: i.description,
        salePrice: i.salePrice,
        promoPrice: i.promoPrice,
        cost: i.cost,
        availableQuantity: i.availableQuantity,
        externalItemId: i.externalItemId,
        accountId: i.accountId,
      })),
      statusLogs: c.statusLogs.map((log) => ({
        status: log.status,
        enteredAt: log.enteredAt.toISOString(),
        note: log.note,
      })),
      origin: c.project
        ? {
            projectId: c.project.id,
            projectName: c.project.name,
            parent: c.project.parent
              ? { id: c.project.parent.id, name: c.project.parent.name }
              : null,
            children: c.project.children.map((ch) => ({ id: ch.id, name: ch.name })),
          }
        : null,
    },
  });
}

export async function PATCH(request: Request, ctx: RouteContext<"/api/campaigns/[id]">) {
  const session = await auth();
  const guard = await requireSessionWith(session, "editar_campanha");
  if (!guard.ok) return guard.response;

  const { id } = await ctx.params;
  const existing = await prisma.campaign.findUnique({
    where: { id },
    select: {
      id: true,
      accountId: true,
      name: true,
      startDate: true,
      endDate: true,
      status: true,
      projectId: true,
    },
  });
  if (!existing || existing.accountId !== guard.accountId) {
    return Response.json({ error: "Campanha não encontrada." }, { status: 404 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "JSON inválido" }, { status: 400 });
  }
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: "Parâmetros inválidos" }, { status: 400 });
  }

  const startDate = parsed.data.startDate
    ? parseDateKey(parsed.data.startDate)
    : existing.startDate;
  // endDate é nullable. undefined no body = mantém atual; null explícito = limpa;
  // string = parse.
  let endDate: Date | null = existing.endDate;
  if (parsed.data.endDate !== undefined) {
    endDate = parsed.data.endDate ? parseDateKey(parsed.data.endDate) : null;
  }
  // Auto-fill: quando o status muda PRA finalizada e a data fim ainda está
  // vazia, preenche com hoje. Funciona em qualquer caminho (drag-drop no
  // Kanban ou form). Usuário pode editar depois.
  if (
    parsed.data.status === "finalizada" &&
    existing.status !== "finalizada" &&
    !endDate
  ) {
    endDate = new Date();
  }
  if (endDate && endDate < startDate) {
    return Response.json({ error: "Data fim antes da data início." }, { status: 400 });
  }

  // Valida sellerIds quando fornecido — só ativos da Account.
  if (parsed.data.sellerIds !== undefined && parsed.data.sellerIds.length > 0) {
    const found = await prisma.seller.findMany({
      where: {
        id: { in: parsed.data.sellerIds },
        accountId: guard.accountId,
        active: true,
      },
      select: { id: true },
    });
    if (found.length !== parsed.data.sellerIds.length) {
      return Response.json({ error: "Vendedor inválido na lista." }, { status: 400 });
    }
  }

  const data: Parameters<typeof prisma.campaign.update>[0]["data"] = {
    startDate,
    endDate,
  };
  if (parsed.data.name !== undefined) data.name = parsed.data.name.trim();
  if (parsed.data.productFamily !== undefined)
    data.productFamily = parsed.data.productFamily?.trim() || null;
  if (parsed.data.status !== undefined) {
    data.status = parsed.data.status;
    // Reset do "há X dias neste status" quando o status muda de verdade.
    if (parsed.data.status !== existing.status) {
      data.statusChangedAt = new Date();
    }
  }
  if (parsed.data.notes !== undefined) data.notes = parsed.data.notes?.trim() || null;
  if (parsed.data.lastAnalyzedAt !== undefined) {
    data.lastAnalyzedAt = parsed.data.lastAnalyzedAt ? new Date(parsed.data.lastAnalyzedAt) : null;
  }

  // Substitui o set inteiro de sellers e items quando fornecido — simples e
  // atomic via tx. Items é replace-all (mais simples que diff per-item).
  const statusChanged =
    parsed.data.status !== undefined && parsed.data.status !== existing.status;
  // Status da campanha sincroniza pro projeto linkado: revisao OU finalizada
  // levam o projeto pra finalizada (idempotente).
  const FINISH_TRIGGERS = new Set(["revisao", "finalizada"]);
  await prisma.$transaction(async (tx) => {
    await tx.campaign.update({ where: { id }, data });
    if (statusChanged && parsed.data.status) {
      await tx.campaignStatusLog.create({
        data: { campaignId: id, status: parsed.data.status },
      });
      if (
        FINISH_TRIGGERS.has(parsed.data.status) &&
        existing.projectId
      ) {
        const linked = await tx.project.findUnique({
          where: { id: existing.projectId },
          select: { status: true },
        });
        if (linked && linked.status !== "finalizada") {
          const newName = parsed.data.name?.trim() ?? existing.name;
          await tx.project.update({
            where: { id: existing.projectId },
            data: { status: "finalizada", statusChangedAt: new Date() },
          });
          await tx.projectStatusLog.create({
            data: {
              projectId: existing.projectId,
              status: "finalizada",
              note: `Finalizado pela campanha ${newName}`,
            },
          });
        }
      }
    }
    if (parsed.data.sellerIds !== undefined) {
      await tx.campaignSeller.deleteMany({ where: { campaignId: id } });
      if (parsed.data.sellerIds.length > 0) {
        await tx.campaignSeller.createMany({
          data: parsed.data.sellerIds.map((sellerId) => ({ campaignId: id, sellerId })),
        });
      }
    }
    if (parsed.data.items !== undefined) {
      // Diff items pra preservar CampaignItemAd (cascade no delete destruiria).
      // 1. Coleta ids atuais no DB.
      // 2. Items do payload COM id: update preservando.
      // 3. Items SEM id: cria + tenta linkar a ProjectItem por SKU.
      // 4. Items no DB ausentes do payload: delete (cascade dos ads).
      const currentItems = await tx.campaignItem.findMany({
        where: { campaignId: id },
        select: { id: true, sku: true },
      });
      const currentIds = new Set(currentItems.map((c) => c.id));
      const payloadIds = new Set(
        parsed.data.items
          .map((i) => i.id)
          .filter((x): x is string => typeof x === "string"),
      );

      // Resolve ProjectItem ids pra novos items via (campaign.projectId, sku).
      // Sem projetId na campanha, items novos ficam standalone.
      const newSkus = parsed.data.items
        .filter((i) => !i.id)
        .map((i) => i.sku.trim());
      const projectItemBySku = new Map<string, string>();
      if (existing.projectId && newSkus.length > 0) {
        const pis = await tx.projectItem.findMany({
          where: { projectId: existing.projectId, sku: { in: newSkus } },
          select: { id: true, sku: true },
        });
        for (const pi of pis) projectItemBySku.set(pi.sku, pi.id);
      }

      // Delete os que sumiram.
      const toDeleteIds = [...currentIds].filter((cid) => !payloadIds.has(cid));
      if (toDeleteIds.length > 0) {
        await tx.campaignItem.deleteMany({
          where: { id: { in: toDeleteIds }, campaignId: id },
        });
      }
      // Update existentes + create novos.
      for (const i of parsed.data.items) {
        const data = {
          sku: i.sku.trim(),
          title: i.title.trim(),
          description: i.description?.trim() || null,
          salePrice: i.salePrice,
          promoPrice: i.promoPrice ?? null,
          cost: i.cost ?? null,
          ...(typeof i.availableQuantity === "number"
            ? { availableQuantity: i.availableQuantity }
            : {}),
        };
        if (i.id && currentIds.has(i.id)) {
          // NÃO sobrescreve sku/title quando item é linkado a projectItem —
          // a fonte da verdade é o projeto. Só atualiza campos editáveis.
          const existingItem = await tx.campaignItem.findUnique({
            where: { id: i.id },
            select: { projectItemId: true },
          });
          await tx.campaignItem.update({
            where: { id: i.id },
            data: existingItem?.projectItemId
              ? {
                  description: data.description,
                  salePrice: data.salePrice,
                  promoPrice: data.promoPrice,
                  cost: data.cost,
                  ...(typeof i.availableQuantity === "number"
                    ? { availableQuantity: i.availableQuantity }
                    : {}),
                }
              : data,
          });
        } else {
          await tx.campaignItem.create({
            data: {
              campaignId: id,
              projectItemId: projectItemBySku.get(data.sku) ?? null,
              ...data,
            },
          });
        }
      }
    }
  });

  return Response.json({ updated: true });
}

export async function DELETE(_request: Request, ctx: RouteContext<"/api/campaigns/[id]">) {
  const session = await auth();
  const guard = await requireSessionWith(session, "deletar_campanha");
  if (!guard.ok) return guard.response;

  const { id } = await ctx.params;
  const existing = await prisma.campaign.findUnique({
    where: { id },
    select: { id: true, accountId: true },
  });
  if (!existing || existing.accountId !== guard.accountId) {
    return Response.json({ error: "Campanha não encontrada." }, { status: 404 });
  }

  await prisma.campaign.delete({ where: { id } });
  return Response.json({ deleted: true });
}
