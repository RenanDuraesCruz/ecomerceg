import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";

// Busca de produtos do Tiny consultando o ESPELHO LOCAL (`TinyProduct`).
// O espelho é mantido em sincronia via:
//  - Backfill no momento da conexão (`src/lib/tiny-sync.ts`).
//  - Botão "Sincronizar produtos" em /integracoes.
//  - Webhook em `/api/integrations/tiny/webhook` quando produtos mudam no Tiny.
//
// Latência local (~ms) vs upstream (~500ms). Se o produto não existe local,
// significa que está fora de sync — usuário precisa re-sincronizar manualmente.

type ResultItem = { id: string; sku: string; name: string; gtin: string };

export async function GET(request: Request) {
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
    select: { id: true },
  });
  if (!account) {
    return Response.json(
      { error: "Conecte o Tiny ERP em /integracoes" },
      { status: 400 },
    );
  }

  const url = new URL(request.url);
  const q = (url.searchParams.get("q") ?? "").trim();
  if (q.length < 2) {
    return Response.json({ items: [] });
  }
  const limit = Math.min(
    50,
    Math.max(1, Number(url.searchParams.get("limit") ?? "20")),
  );

  // Busca: match parcial case-insensitive em name OU sku, ou match exato em
  // gtin (GTIN é numérico exato, não faz sentido prefix). SQLite com `mode:
  // insensitive` é eficiente com index quando o termo aparece no começo;
  // como o usuário pode buscar substring, varremos os índices mas pra
  // catálogos até ~50k SQLite resolve em <50ms.
  const products = await prisma.tinyProduct.findMany({
    where: {
      accountId: account.id,
      active: true,
      OR: [
        { name: { contains: q } },
        { sku: { contains: q } },
        { gtin: q },
      ],
    },
    orderBy: { name: "asc" },
    take: limit,
    select: { externalId: true, sku: true, name: true, gtin: true },
  });

  const items: ResultItem[] = products.map((p) => ({
    id: p.externalId,
    sku: p.sku ?? "",
    name: p.name,
    gtin: p.gtin ?? "",
  }));

  return Response.json({ items });
}
