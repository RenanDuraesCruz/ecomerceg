// Tipos de campanha. Hoje só "ANUNCIOS"; futuros tipos entram no array e
// ganham labels aqui. UI/rotas atuais ficam fechadas em ANUNCIOS.
export const CAMPAIGN_TYPES = ["ANUNCIOS"] as const;
export type CampaignType = (typeof CAMPAIGN_TYPES)[number];

export const CAMPAIGN_TYPE_LABELS: Record<CampaignType, string> = {
  ANUNCIOS: "Campanha de Anúncios",
};

export function isCampaignType(value: string): value is CampaignType {
  return (CAMPAIGN_TYPES as readonly string[]).includes(value);
}
