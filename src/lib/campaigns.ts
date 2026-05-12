export const CAMPAIGN_STATUSES = [
  "em_aberto",
  "em_andamento",
  "revisao",
  "finalizada",
] as const;
export type CampaignStatus = (typeof CAMPAIGN_STATUSES)[number];

export const CAMPAIGN_STATUS_LABELS: Record<CampaignStatus, string> = {
  em_aberto: "Em aberto",
  em_andamento: "Em andamento",
  revisao: "Revisão",
  finalizada: "Finalizada",
};

// Cores pra Badge (Tailwind class tokens). Mesma paleta usada nos Card de
// integração — mantém consistência visual.
export const CAMPAIGN_STATUS_BADGE: Record<CampaignStatus, string> = {
  em_aberto: "bg-amber-100 text-amber-900 border-amber-200",
  em_andamento: "bg-emerald-100 text-emerald-900 border-emerald-200",
  revisao: "bg-sky-100 text-sky-900 border-sky-200",
  finalizada: "bg-slate-100 text-slate-700 border-slate-200",
};

export function isCampaignStatus(value: string): value is CampaignStatus {
  return (CAMPAIGN_STATUSES as readonly string[]).includes(value);
}

// Margem = (preço − custo) / preço. Retorna null quando custo é null/zero
// ou preço é zero (evita NaN/divisão por zero).
export function computeMargin(price: number | null | undefined, cost: number | null | undefined): number | null {
  if (price == null || cost == null) return null;
  if (price <= 0) return null;
  return (price - cost) / price;
}
