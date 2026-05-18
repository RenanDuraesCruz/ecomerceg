// SQLite doesn't support enums; we enforce them in TS instead.

export const INTEGRATION_PROVIDERS = ["MERCADO_LIVRE", "SHOPEE", "TINY_ERP"] as const;
export type IntegrationProvider = (typeof INTEGRATION_PROVIDERS)[number];

export const INTEGRATION_STATUSES = [
  "AWAITING_CONFIG",
  "CONNECTED",
  "ERROR",
  "DISCONNECTED",
] as const;
export type IntegrationStatus = (typeof INTEGRATION_STATUSES)[number];

export const PROVIDER_LABELS: Record<IntegrationProvider, string> = {
  MERCADO_LIVRE: "Mercado Livre",
  SHOPEE: "Shopee",
  TINY_ERP: "Tiny ERP",
};

export const PROVIDER_DESCRIPTIONS: Record<IntegrationProvider, string> = {
  MERCADO_LIVRE: "Sincronize vendas, visitas e anúncios das suas contas Mercado Livre.",
  SHOPEE: "Conecte uma ou mais lojas Shopee para acompanhar pedidos e métricas.",
  TINY_ERP: "Integre o Tiny ERP para conciliar estoque e vendas em um só lugar.",
};

// Which providers support multiple accounts per user.
export const MULTI_ACCOUNT_PROVIDERS: ReadonlySet<IntegrationProvider> = new Set([
  "MERCADO_LIVRE",
  "SHOPEE",
]);

// Providers que representam um marketplace/canal de venda — geram pedidos e
// métricas no dashboard. ERPs (Tiny) ficam de fora: são fonte de catálogo, não
// de vendas. Use este set pra filtrar listas de "loja" no UI / queries de
// métricas.
export const MARKETPLACE_PROVIDERS: ReadonlySet<IntegrationProvider> = new Set([
  "MERCADO_LIVRE",
  "SHOPEE",
]);
