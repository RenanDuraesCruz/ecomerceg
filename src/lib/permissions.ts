// Catálogo de permissões granulares pra MEMBERS de uma Account.
// OWNER tem todas as permissões implicitamente (a checagem `hasPermission`
// retorna true sem ler `permissionsJson`).
//
// Quando adicionar uma permissão nova: adicionar aqui + atualizar UI da página
// /cadastros/equipe (dialog de convite + edição inline).

export const PERMISSION_KEYS = [
  // Análise / Dashboard
  "ver_dashboard_vendas",

  // Campanhas
  "ver_campanhas",
  "criar_campanha",
  "editar_campanha",
  "deletar_campanha",
  "publicar_anuncio_ml",

  // Projetos
  "ver_projetos",
  "editar_projetos",

  // Vendedores (cadastros)
  "ver_vendedores",
  "editar_vendedores",

  // Integrações
  "ver_integracoes",
  "conectar_integracao",
  "desconectar_integracao",
  "sincronizar",

  // Equipe (gerenciamento de funcionários) — só OWNER tem por padrão
  "ver_equipe",
  "gerenciar_equipe",

  // Escopo de dados — quando true, todas as queries filtram pelo Seller
  // vinculado ao User (User.linkedSellerId). Member sem linkedSellerId +
  // restrito_ao_proprio_vendedor=true não vê nada (fail-safe).
  "restrito_ao_proprio_vendedor",
] as const;

export type PermissionKey = (typeof PERMISSION_KEYS)[number];

export type PermissionsMap = Partial<Record<PermissionKey, boolean>>;

// Agrupamento pra UI montar a lista no dialog de convite/edição.
export const PERMISSION_GROUPS: Array<{
  label: string;
  permissions: Array<{ key: PermissionKey; label: string; description?: string }>;
}> = [
  {
    label: "Análise / Dashboard",
    permissions: [
      { key: "ver_dashboard_vendas", label: "Ver dashboard de vendas" },
    ],
  },
  {
    label: "Campanhas",
    permissions: [
      { key: "ver_campanhas", label: "Ver campanhas" },
      { key: "criar_campanha", label: "Criar campanha" },
      { key: "editar_campanha", label: "Editar campanha" },
      { key: "deletar_campanha", label: "Excluir campanha" },
      {
        key: "publicar_anuncio_ml",
        label: "Publicar anúncio no Mercado Livre",
        description: "Ação irreversível — manda anúncio pro ML.",
      },
    ],
  },
  {
    label: "Projetos",
    permissions: [
      { key: "ver_projetos", label: "Ver projetos" },
      { key: "editar_projetos", label: "Criar/editar projetos" },
    ],
  },
  {
    label: "Vendedores",
    permissions: [
      { key: "ver_vendedores", label: "Ver vendedores" },
      { key: "editar_vendedores", label: "Criar/editar vendedores" },
    ],
  },
  {
    label: "Integrações",
    permissions: [
      { key: "ver_integracoes", label: "Ver integrações" },
      { key: "conectar_integracao", label: "Conectar integração" },
      { key: "desconectar_integracao", label: "Desconectar integração" },
      { key: "sincronizar", label: "Sincronizar dados" },
    ],
  },
  {
    label: "Equipe",
    permissions: [
      { key: "ver_equipe", label: "Ver equipe" },
      {
        key: "gerenciar_equipe",
        label: "Convidar/editar funcionários",
        description: "Recomendado deixar só pro dono da conta.",
      },
    ],
  },
  {
    label: "Escopo de dados",
    permissions: [
      {
        key: "restrito_ao_proprio_vendedor",
        label: "Restrito ao próprio vendedor",
        description:
          "Quando ligado, o funcionário só vê campanhas/vendas do vendedor vinculado a ele.",
      },
    ],
  },
];

export const PERMISSION_LABELS: Record<PermissionKey, string> = Object.fromEntries(
  PERMISSION_GROUPS.flatMap((g) => g.permissions).map((p) => [p.key, p.label]),
) as Record<PermissionKey, string>;

export type UserRole = "OWNER" | "MEMBER";

export function isOwner(role: string | null | undefined): role is "OWNER" {
  return role === "OWNER";
}

// Permissões default pra um funcionário recém-convidado. Tudo `false` — OWNER
// marca o que liberar no dialog de convite.
export function emptyPermissions(): PermissionsMap {
  return {};
}

// Conjunto completo de permissões (usado quando promovemos alguém a "todas
// as permissões" sem ser OWNER, ou pra UI mostrar "marcar todas").
export function allPermissions(): PermissionsMap {
  return Object.fromEntries(PERMISSION_KEYS.map((k) => [k, true])) as PermissionsMap;
}

// Parse seguro de permissionsJson vindo do DB. Retorna mapa vazio se inválido.
export function parsePermissions(json: string | null | undefined): PermissionsMap {
  if (!json) return {};
  try {
    const parsed = JSON.parse(json) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: PermissionsMap = {};
    for (const key of PERMISSION_KEYS) {
      const v = (parsed as Record<string, unknown>)[key];
      if (typeof v === "boolean") out[key] = v;
    }
    return out;
  } catch {
    return {};
  }
}

export function serializePermissions(perms: PermissionsMap): string {
  const cleaned: PermissionsMap = {};
  for (const key of PERMISSION_KEYS) {
    if (typeof perms[key] === "boolean") cleaned[key] = perms[key];
  }
  return JSON.stringify(cleaned);
}

// Checagem central: OWNER passa sempre. MEMBER passa se a flag estiver true.
export function hasPermission(
  role: string | null | undefined,
  perms: PermissionsMap,
  key: PermissionKey,
): boolean {
  if (isOwner(role)) return true;
  return perms[key] === true;
}

// Forma session-friendly de ler permissões. Aceita o shape exato que vai no JWT.
export type SessionAuth = {
  role: string | null | undefined;
  permissions: PermissionsMap | null | undefined;
  linkedSellerId: string | null | undefined;
};

export function sessionHas(session: SessionAuth, key: PermissionKey): boolean {
  return hasPermission(session.role, session.permissions ?? {}, key);
}

// Conveniência pros endpoints: lança 403 se faltar permissão. Use só em
// handlers HTTP — pra render server-side, prefira sessionHas + redirect.
export class PermissionDeniedError extends Error {
  constructor(public permission: PermissionKey) {
    super(`Permission denied: ${permission}`);
    this.name = "PermissionDeniedError";
  }
}

export function requirePermission(session: SessionAuth, key: PermissionKey): void {
  if (!sessionHas(session, key)) {
    throw new PermissionDeniedError(key);
  }
}
