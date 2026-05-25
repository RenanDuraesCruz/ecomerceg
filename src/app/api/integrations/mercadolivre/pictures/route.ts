import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { requireSessionWith } from "@/lib/account-scope";
import { mlFetch, MlFetchError } from "@/lib/ml-fetch";

// Upload de foto pro Mercado Livre. Dois modos:
//  - multipart com campo `file` (binário) → `POST /pictures/items/upload`
//  - JSON `{url, accountId?}` → `POST /pictures` com `{source: url}` (ML baixa)
//
// `accountId` opcional em ambos os modos; sem ele, usa a primeira ML CONNECTED
// do user.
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
  const guard = await requireSessionWith(session);
  if (!guard.ok) return guard.response;

  const contentType = request.headers.get("content-type") ?? "";
  const isJson = contentType.includes("application/json");

  let file: File | null = null;
  let urlSource: string | null = null;
  let accountIdRaw: string | null = null;

  if (isJson) {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return Response.json({ error: "JSON inválido" }, { status: 400 });
    }
    const parsed = body as { url?: unknown; accountId?: unknown };
    if (typeof parsed.url !== "string" || !parsed.url.trim()) {
      return Response.json(
        { error: "Campo `url` obrigatório" },
        { status: 400 },
      );
    }
    const trimmedUrl = parsed.url.trim();
    try {
      const u = new URL(trimmedUrl);
      if (u.protocol !== "https:" && u.protocol !== "http:") {
        throw new Error("scheme");
      }
    } catch {
      return Response.json(
        { error: "URL inválida (precisa ser http/https)" },
        { status: 400 },
      );
    }
    urlSource = trimmedUrl;
    if (typeof parsed.accountId === "string") accountIdRaw = parsed.accountId;
  } else {
    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      return Response.json(
        { error: "Esperado multipart/form-data ou JSON" },
        { status: 400 },
      );
    }
    const f = form.get("file");
    if (!(f instanceof File)) {
      return Response.json(
        { error: "Campo `file` obrigatório (binário)" },
        { status: 400 },
      );
    }
    if (f.size === 0) {
      return Response.json({ error: "Arquivo vazio" }, { status: 400 });
    }
    if (f.size > MAX_BYTES) {
      return Response.json(
        { error: `Arquivo acima de ${MAX_BYTES / 1024 / 1024}MB` },
        { status: 413 },
      );
    }
    file = f;
    const aid = form.get("accountId");
    if (typeof aid === "string") accountIdRaw = aid;
  }

  const accountWhere = accountIdRaw
    ? { id: accountIdRaw, accountId: guard.accountId }
    : {
        accountId: guard.accountId,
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

  try {
    let json: MlPictureResponse;
    if (urlSource) {
      // ML baixa a imagem da URL fornecida e cria um picture id próprio.
      json = await mlFetch<MlPictureResponse>(account, `/pictures`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ source: urlSource }),
      });
    } else if (file) {
      // Reembala em novo FormData só com `file` (sem accountId).
      const uploadForm = new FormData();
      uploadForm.append("file", file, file.name || "upload.jpg");
      json = await mlFetch<MlPictureResponse>(
        account,
        `/pictures/items/upload`,
        { method: "POST", body: uploadForm },
      );
    } else {
      return Response.json({ error: "Sem arquivo nem URL" }, { status: 400 });
    }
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
