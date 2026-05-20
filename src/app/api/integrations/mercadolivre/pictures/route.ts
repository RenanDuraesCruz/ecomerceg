import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { mlFetch, MlFetchError } from "@/lib/ml-fetch";

// Upload de foto pro Mercado Livre via `POST /pictures/items/upload`.
// Aceita multipart com campo `file` (binário) + opcional `accountId` (string).
// Sem accountId, usa a primeira ML CONNECTED do user (suficiente pra V1; ML
// pictures não são per-account no sentido estrito — qualquer seller pode
// referenciar o id, mas a posse fica com quem subiu).
//
// Retorna `{id, url, secureUrl}` — `id` é o picture id ML usado em
// `item.pictures[].id` no payload de criação do anúncio.

const MAX_BYTES = 10 * 1024 * 1024; // 10 MB — ML aceita até 32MB mas segura aqui

type MlPictureResponse = {
  id: string;
  source?: string | null;
  secure_url?: string | null;
  url?: string | null;
  variations?: {
    size?: string;
    url?: string | null;
    secure_url?: string | null;
  }[];
};

// Constrói URL canônica da CDN a partir do picture id. ML expõe imagens em
// `https://http2.mlstatic.com/D_<id>-O.jpg` (original). Usado como fallback
// quando `source`/`secure_url`/`variations` vêm vazios na resposta.
function buildCanonicalUrl(id: string) {
  return `https://http2.mlstatic.com/D_${id}-O.jpg`;
}

export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return Response.json(
      { error: "Esperado multipart/form-data" },
      { status: 400 },
    );
  }
  const file = form.get("file");
  const accountId = form.get("accountId");
  if (!(file instanceof File)) {
    return Response.json(
      { error: "Campo `file` obrigatório (binário)" },
      { status: 400 },
    );
  }
  if (file.size === 0) {
    return Response.json({ error: "Arquivo vazio" }, { status: 400 });
  }
  if (file.size > MAX_BYTES) {
    return Response.json(
      { error: `Arquivo acima de ${MAX_BYTES / 1024 / 1024}MB` },
      { status: 413 },
    );
  }

  const accountWhere = accountId
    ? { id: String(accountId), userId: session.user.id }
    : {
        userId: session.user.id,
        provider: "MERCADO_LIVRE",
        status: "CONNECTED",
      };
  const account = await prisma.integrationAccount.findFirst({
    where: accountWhere,
    orderBy: { lastSyncAt: "desc" },
    select: {
      id: true,
      provider: true,
      status: true,
      accessToken: true,
      refreshToken: true,
      tokenExpiresAt: true,
    },
  });
  if (!account || account.provider !== "MERCADO_LIVRE") {
    return Response.json(
      { error: "Conecte uma conta Mercado Livre em /integracoes" },
      { status: 400 },
    );
  }
  if (account.status !== "CONNECTED") {
    return Response.json(
      { error: "Conta ML não está conectada" },
      { status: 400 },
    );
  }

  // Reembala em novo FormData só com o `file` pra evitar vazar `accountId`
  // (que o ML ignoraria mas é higiene).
  const uploadForm = new FormData();
  uploadForm.append("file", file, file.name || "upload.jpg");

  try {
    const json = await mlFetch<MlPictureResponse>(
      account,
      `/pictures/items/upload`,
      { method: "POST", body: uploadForm },
    );
    // ML às vezes devolve `source`/`secure_url` no top-level; outras vezes só
    // popula `variations[]`. Quando nada vier, fallback pra URL canônica
    // construída a partir do id.
    const fromVariations =
      json.variations?.find((v) => v.secure_url || v.url) ?? undefined;
    const secureUrl =
      json.secure_url ??
      fromVariations?.secure_url ??
      json.source ??
      fromVariations?.url ??
      buildCanonicalUrl(json.id);
    const url =
      json.source ??
      fromVariations?.url ??
      json.secure_url ??
      fromVariations?.secure_url ??
      buildCanonicalUrl(json.id);
    return Response.json({ id: json.id, url, secureUrl });
  } catch (err) {
    if (err instanceof MlFetchError) {
      return Response.json(
        { error: `ML ${err.status}: ${err.body || err.message}` },
        { status: 502 },
      );
    }
    return Response.json(
      { error: err instanceof Error ? err.message : "Erro ML" },
      { status: 502 },
    );
  }
}
