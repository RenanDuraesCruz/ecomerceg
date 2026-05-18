import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { tinyFetch, TinyFetchError } from "@/lib/tiny-fetch";

// Estrutura assumida da resposta de `/produtos` na Tiny API v3. Se o formato
// real diferir, ajustamos o mapeamento aqui sem impactar o consumer (o front
// recebe sempre `{ items: [{ id, sku, name }] }`).
type TinyProductSearchResponse = {
  itens?: Array<{
    id?: number | string;
    sku?: string | null;
    nome?: string | null;
    descricao?: string | null;
  }>;
};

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

  const url = new URL(request.url);
  const q = (url.searchParams.get("q") ?? "").trim();
  if (q.length < 2) {
    // Evita request inútil pro Tiny enquanto o usuário ainda digita uma letra.
    return Response.json({ items: [] });
  }
  const limit = Math.min(
    50,
    Math.max(1, Number(url.searchParams.get("limit") ?? "20")),
  );

  try {
    const data = await tinyFetch<TinyProductSearchResponse>(
      account,
      `/produtos?nome=${encodeURIComponent(q)}&limit=${limit}`,
    );
    const items = (data.itens ?? []).map((p) => ({
      id: p.id != null ? String(p.id) : "",
      sku: p.sku ?? "",
      name: p.nome ?? "",
    }));
    return Response.json({ items });
  } catch (err) {
    if (err instanceof TinyFetchError) {
      return Response.json(
        { error: `Tiny ${err.status}: ${err.message}` },
        { status: err.status === 401 ? 401 : 502 },
      );
    }
    return Response.json(
      { error: err instanceof Error ? err.message : "Erro inesperado" },
      { status: 500 },
    );
  }
}
