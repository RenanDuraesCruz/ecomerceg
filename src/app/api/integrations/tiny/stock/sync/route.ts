import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { syncAllTinyProductStocks } from "@/lib/tiny-sync";

// POST — dispara backfill completo de estoque. Itera todos TinyProducts ativos
// e busca /estoque/{id} pra cada um. Demorado (~35 min pra 4k produtos) mas
// só precisa rodar uma vez; depois disso o webhook mantém em dia.
export async function POST() {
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
