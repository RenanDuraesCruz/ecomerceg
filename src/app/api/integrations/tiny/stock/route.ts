import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { requireSessionWith } from "@/lib/account-scope";

// GET /api/integrations/tiny/stock?skus=12,1445,2712
//
// Retorna mapping `{ stocks: { [sku]: { stock: number|null, updatedAt: string|null } } }`
// — lê do espelho local `TinyProduct.stock` (mantido pelo webhook ou backfill).
// SKUs sem produto local ou sem estoque sincronizado retornam null.
export async function GET(request: Request) {
  const session = await auth();
  const guard = await requireSessionWith(session);
  if (!guard.ok) return guard.response;
  const url = new URL(request.url);
  const skusRaw = (url.searchParams.get("skus") ?? "").trim();
  if (!skusRaw) {
    return Response.json({ stocks: {} });
  }
  const skus = Array.from(
    new Set(
      skusRaw
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  );
  if (skus.length === 0) {
    return Response.json({ stocks: {} });
  }

  const account = await prisma.integrationAccount.findFirst({
    where: {
      accountId: guard.accountId,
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

  const products = await prisma.tinyProduct.findMany({
    where: {
      accountId: account.id,
      active: true,
      sku: { in: skus },
    },
    select: { sku: true, stock: true, stockUpdatedAt: true },
  });

  const stocks: Record<
    string,
    { stock: number | null; updatedAt: string | null }
  > = {};
  for (const p of products) {
    if (!p.sku) continue;
    stocks[p.sku] = {
      stock: p.stock,
      updatedAt: p.stockUpdatedAt ? p.stockUpdatedAt.toISOString() : null,
    };
  }
  return Response.json({ stocks });
}
