// Tipos de projeto. Hoje só "Produtos Novos"; futuros tipos entram no array
// e ganham labels aqui. UI/rotas atuais ficam fechadas em PRODUTOS_NOVOS.
export const PROJECT_TYPES = ["PRODUTOS_NOVOS"] as const;
export type ProjectType = (typeof PROJECT_TYPES)[number];

export const PROJECT_TYPE_LABELS: Record<ProjectType, string> = {
  PRODUTOS_NOVOS: "Produtos Novos",
};

// Fluxo: aberto → andamento → finalizado. Em campanhas, "em_aberto" não
// existe — só em projetos.
export const PROJECT_STATUSES = [
  "em_aberto",
  "em_andamento",
  "finalizada",
] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

export const PROJECT_STATUS_LABELS: Record<ProjectStatus, string> = {
  em_aberto: "Aberto",
  em_andamento: "Andamento",
  finalizada: "Finalizado",
};

export const PROJECT_STATUS_BADGE: Record<ProjectStatus, string> = {
  em_aberto: "bg-amber-100 text-amber-900 border-amber-200",
  em_andamento: "bg-emerald-100 text-emerald-900 border-emerald-200",
  finalizada: "bg-slate-100 text-slate-700 border-slate-200",
};

export function isProjectStatus(value: string): value is ProjectStatus {
  return (PROJECT_STATUSES as readonly string[]).includes(value);
}

export function isProjectType(value: string): value is ProjectType {
  return (PROJECT_TYPES as readonly string[]).includes(value);
}
