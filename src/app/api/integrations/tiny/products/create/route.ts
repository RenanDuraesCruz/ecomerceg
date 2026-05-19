import { z } from "zod";

import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { tinyFetch, TinyFetchError } from "@/lib/tiny-fetch";

// Criação rápida de produto no Tiny. Cobre 3 classes: simples, fabricado, kit.
// Para Kit/Fabricado o caller envia `components` com {externalId, quantity}.
//
// Payload do Tiny v3 é melhor esforço (a doc pública é Swagger renderizado em
// JS, não consegui extrair autoritativamente o schema). Estrutura mandada:
//   { sku, descricao, gtin, unidade, tipo: "P", classeProduto, kit?, producao? }
// Se o Tiny rejeitar, propagamos o body do erro com status 422 e o caller
// renderiza inline. Iteramos o payload conforme o erro retornado.
//
// Após sucesso na API do Tiny: upsert na tabela local `TinyProduct` (assim o
// produto fica visível imediatamente em buscas, sem esperar o cron) e cria
// ProjectItem opcionalmente quando `projectId` vem no payload.

const PROJECT_TYPE = "PRODUTOS_NOVOS";

const componentSchema = z.object({
  externalId: z.string().min(1),
  quantity: z.number().positive(),
});

const bodySchema = z
  .object({
    type: z.enum(["simples", "fabricado", "kit"]),
    sku: z.string().min(1).max(120),
    name: z.string().min(1).max(200),
    gtin: z.string().min(1).max(40),
    unit: z.string().min(1).max(10),
    components: z.array(componentSchema).optional(),
    projectId: z.string().min(1).optional(),
  })
  .refine(
    (b) =>
      b.type === "simples"
        ? !b.components || b.components.length === 0
        : !!b.components && b.components.length > 0,
    {
      message: "Kit e Fabricado exigem ao menos 1 componente; Simples não aceita.",
      path: ["components"],
    },
  );

// Tiny v3: campo `tipo` carrega a classe do produto. Valores únicos por
// caractere (confirmado via GET /produtos retornando "tipo":"F" pra fabricado).
// Não usa "classeProduto" — essa era a nomenclatura da v2.
const TIPO_BY_TYPE = {
  simples: "S",
  fabricado: "F",
  kit: "K",
} as const;

type TinyCreateResponse = {
  id?: number | string;
  produto?: { id?: number | string };
};

export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const account = await prisma.integrationAccount.findFirst({
    where: {
      userId: session.user.id,
      provider: "TINY_ERP",
      status: "CONNECTED",
    },
    select: {
      id: true,
      accessToken: true,
      refreshToken: true,
      tokenExpiresAt: true,
    },
  });
  if (!account) {
    return Response.json(
      { error: "Conecte o Tiny ERP em /integracoes" },
      { status: 400 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "JSON inválido" }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return Response.json(
      { error: first.message, field: first.path[0] ?? null },
      { status: 400 },
    );
  }

  // Se o caller pediu auto-add num projeto, valida ownership antes de mexer no Tiny.
  let targetProject: { id: string } | null = null;
  if (parsed.data.projectId) {
    const proj = await prisma.project.findUnique({
      where: { id: parsed.data.projectId },
      select: { id: true, userId: true, type: true },
    });
    if (
      !proj ||
      proj.userId !== session.user.id ||
      proj.type !== PROJECT_TYPE
    ) {
      return Response.json(
        { error: "Projeto não encontrado." },
        { status: 404 },
      );
    }
    targetProject = { id: proj.id };
  }

  // Monta payload Tiny. Componentes vão como { produto: {id}, quantidade }.
  type TinyComponent = {
    produto: { id: string };
    quantidade: number;
  };
  const tinyComponents: TinyComponent[] | undefined = parsed.data.components?.map(
    (c) => ({
      produto: { id: c.externalId },
      quantidade: c.quantity,
    }),
  );

  // Tiny v3 espelha o GET /produtos: `tipo` é "S" | "F" | "K" (não há
  // `classeProduto` separado). Confirmed via inspect-tiny-raw.ts.
  const tinyPayload: Record<string, unknown> = {
    sku: parsed.data.sku.trim(),
    descricao: parsed.data.name.trim(),
    gtin: parsed.data.gtin.trim(),
    unidade: parsed.data.unit.trim(),
    tipo: TIPO_BY_TYPE[parsed.data.type],
  };
  // Tiny v3: `kit` e `producao` são objetos (XxxRequestModel) com array
  // aninhado em `produtos`. Iterações que validamos:
  //   1. Array direto → "tipo 'array' não é válido para 'producao'"
  //   2. { itens: [...] } → "Informe ao menos um produto..."
  //   3. { produtos: [...] } → forma correta (deduzida pela mensagem 2).
  // `producao` aceita também `etapas` (etapas de produção) — não usamos.
  if (parsed.data.type === "kit" && tinyComponents) {
    tinyPayload.kit = { produtos: tinyComponents };
  }
  if (parsed.data.type === "fabricado" && tinyComponents) {
    tinyPayload.producao = { produtos: tinyComponents };
  }

  // Mapeia campo do Tiny → campo do form. Campos internos (que não existem no
  // form) viram banner global.
  const TINY_FIELD_TO_FORM: Record<string, string> = {
    sku: "sku",
    descricao: "name",
    nome: "name",
    gtin: "gtin",
    unidade: "unit",
    kit: "components",
    producao: "components",
  };

  let tinyResponse: TinyCreateResponse;
  try {
    tinyResponse = await tinyFetch<TinyCreateResponse>(account, "/produtos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(tinyPayload),
    });
  } catch (err) {
    if (err instanceof TinyFetchError) {
      // Tiny devolve: { mensagem, detalhes: [{campo, mensagem}] }. Pegamos
      // o primeiro detalhe e tentamos mapear pra campo do form.
      let formField: string | null = null;
      let humanMessage = err.body || err.message;
      try {
        const parsed = JSON.parse(err.body ?? "") as {
          mensagem?: string;
          detalhes?: { campo?: string; mensagem?: string }[];
        };
        const first = parsed.detalhes?.[0];
        if (first?.campo) {
          formField = TINY_FIELD_TO_FORM[first.campo] ?? null;
          humanMessage = first.mensagem
            ? `${first.campo}: ${first.mensagem}`
            : parsed.mensagem ?? humanMessage;
        } else if (parsed.mensagem) {
          humanMessage = parsed.mensagem;
        }
      } catch {
        // body não é JSON — usa raw mesmo.
      }
      return Response.json(
        {
          error: humanMessage,
          field: formField,
          tinyStatus: err.status,
        },
        { status: 422 },
      );
    }
    return Response.json(
      { error: err instanceof Error ? err.message : "Erro Tiny" },
      { status: 502 },
    );
  }

  const externalId = String(
    tinyResponse.id ?? tinyResponse.produto?.id ?? "",
  ).trim();
  if (!externalId) {
    return Response.json(
      { error: "Tiny aceitou mas não devolveu id do produto criado." },
      { status: 502 },
    );
  }

  // Espelho local — assim a busca em /api/integrations/tiny/products já encontra
  // o produto sem esperar o cron (*/15 min).
  await prisma.tinyProduct.upsert({
    where: {
      accountId_externalId: { accountId: account.id, externalId },
    },
    create: {
      accountId: account.id,
      externalId,
      sku: parsed.data.sku.trim(),
      name: parsed.data.name.trim(),
      gtin: parsed.data.gtin.trim(),
      active: true,
      raw: JSON.stringify(tinyPayload),
    },
    update: {
      sku: parsed.data.sku.trim(),
      name: parsed.data.name.trim(),
      gtin: parsed.data.gtin.trim(),
      active: true,
      syncedAt: new Date(),
    },
  });

  // Auto-add no projeto (se informado). Não duplica se o SKU já estiver lá.
  let projectItemCreated = false;
  if (targetProject) {
    const exists = await prisma.projectItem.findUnique({
      where: {
        projectId_sku: {
          projectId: targetProject.id,
          sku: parsed.data.sku.trim(),
        },
      },
      select: { id: true },
    });
    if (!exists) {
      const maxRow = await prisma.projectItem.aggregate({
        where: { projectId: targetProject.id },
        _max: { sortOrder: true },
      });
      await prisma.projectItem.create({
        data: {
          projectId: targetProject.id,
          sku: parsed.data.sku.trim(),
          name: parsed.data.name.trim(),
          sortOrder: (maxRow._max.sortOrder ?? 0) + 1,
        },
      });
      projectItemCreated = true;
    }
  }

  return Response.json({
    product: {
      externalId,
      sku: parsed.data.sku.trim(),
      name: parsed.data.name.trim(),
    },
    projectItemCreated,
  });
}
