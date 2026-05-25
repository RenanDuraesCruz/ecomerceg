import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { requireSessionWith } from "@/lib/account-scope";
import { syncAllTinyProductStocks } from "@/lib/tiny-sync";

// POST — dispara backfill completo de estoque. Itera todos TinyProducts ativos
// e busca /estoque/{id} pra cada um. Demorado (~35 min pra 4k produtos) mas
// só precisa rodar uma vez; depois disso o webhook mantém em dia.
export async function POST() {
  const session = await auth();
  const guard = await requireSessionWith(session, "sincronizar");
  if (!guard.ok) return guard.response;
  const account = await prisma.integrationAccount.findFirst({
    where: {
      accountId: guard.accountId,
      provider: "TINY_ERP",
      status: "CONNECTED",
    },
  });
  if (!account) {
    return Response.json(
      { error: "Conecte o Tiny ERP em /integracoes" },
      { status: 400 },
    );
  }
  try {
    const result = await syncAllTinyProductStocks(account);
    return Response.json({ ok: true, ...result });
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : "Erro inesperado" },
      { status: 500 },
    );
  }
}
