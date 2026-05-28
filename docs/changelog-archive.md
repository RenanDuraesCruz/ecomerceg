# Changelog archive

Entradas históricas removidas de `CLAUDE.md#Recent changes` para enxugar o contexto carregado em toda sessão. Mantenha aqui o que ficou relevante para entender decisões passadas; para detalhes operacionais use `git log` e `~/.claude/plans/`.

## v4.0 / 2026-05-18

- **Tiny ERP integrado (API v3, OAuth Keycloak)**: `src/lib/tiny.ts` + `src/lib/tiny-fetch.ts` espelham padrão ML. Single-account enforced em `/api/integrations/tiny/connect`. Token JWT `sub` vira `externalAccountId`.
- **Espelho local de produtos** (`TinyProduct`, migration `add_tiny_products`): backfill paginado via `offset`+`limit` (Tiny ignora `pagina`/`limite` PT-BR — descoberta crítica), throttle 500ms entre páginas, retry 429 com backoff até 5x. Hard-delete de produtos sumidos. Campo bruto da API é `descricao` (mapeado pra `name` com fallback `nome`). Cron `*/15 * * * *` BRT mantém em dia.
- **Busca em `/api/integrations/tiny/products`** passa a consultar `TinyProduct` local (substitui chamada upstream): latência <50ms vs ~500ms. Match parcial em `name` e `sku` apenas (GTIN guardado mas fora da busca).
- **`<SkuSearchInput>`** (`src/components/sku-search-input.tsx`): autocomplete debounced 300ms, race-safe via requestId, dropdown clicável 1-clique → snapshot SKU+nome pro `ProjectItem`. Substitui input manual no dialog "Adicionar SKU".
- **Webhook receiver** preparado em `/api/integrations/tiny/webhook` (token via query). Tiny v3 só oferece eventos de vendas/pedidos enviados/estoque/NF — nenhum de produto — então UI do webhook ficou comentada por enquanto; código pronto pra reabilitar.
- **`MARKETPLACE_PROVIDERS`** em `src/lib/integrations.ts` separa ERP (Tiny) de marketplace (ML/Shopee). Filtros de Loja em `/dashboard/analise-geral-de-anuncios`, `/api/metrics`, `/api/metrics/items`, `/api/campaigns/analytics*` excluem ERPs.
- **Hierarquia Project↔Campaign rigorosa**: campanha standalone removida (UI + API). Spawn obrigatório via projeto. Chips na listagem (`linkedCampaignName`, `childrenCount`). Card "Origem" no detalhe da campanha. Status logs ganham `note` opcional (migration `add_status_log_notes`).
- **Consumo de pai vazio + renumeração**: ao puxar último item de um sub via `pull-from-parent`, o pai é hard-deletado, o sub mais antigo herda o nome (transição via placeholder pra evitar colisão unique), demais subs renumeram via regex preservando nomes custom. Campanha viva no pai bloqueia (409); campanhas finalizadas re-linkam.
- **`/integracoes` em linhas accordion**: layout vertical, expansão por clique, auto-expandido em ERROR. `ProviderCard` removido, substituído por `ProviderRow`.
- **Botões de excluir** em listagens de Project e Campaign com validação no backend (Project não exclui se tem subs/campanhas vinculadas).

## 2026-05-12

- Sidebar ganha **Cadastros** como 4º item. `/dashboard/campanhas/*` e `/dashboard/vendedores` movidos pra `/cadastros/*`. `/dashboard` fica só com Relatórios. (Layout foi reorganizado depois em v0.1.6 → `/gestao/comercial`.)
- `IntegrationAccount.responsibleSellerId` (FK opcional pra Seller) — dropdown em `/integracoes` por card. Filtro VENDEDOR em `/dashboard/anuncios` (independente, intersecta com Loja). Migration `20260512170113_add_account_responsible_seller`.
- Redesign visual: paleta azul navy (oklch hue 252) + laranja terracotta (hue 45, chroma 0.16), light + dark. Sidebar navy em ambos modos com item ativo laranja. Fontes: Manrope (heading) + Inter (body) via `next/font`. CardTitle e tabela com mais respiro (radius 0.5rem, row height 44px, columns em small-caps).

## v0.2 / 2026-05-11

- Sync ML refactored em `syncAccount(accountId, opts)` com `mode: "backfill" | "incremental"` adaptativo via `lastSyncAt`. Backfill com binary subdivide quando `paging.total > 1000`. Incremental usa `order.date_last_updated.from`. Rebuild parcial preserva dias não tocados. `p-limit(5)` em visits.
- Cron diário `0 6 * * *` BRT via `node-cron` + `src/instrumentation.ts`.
- Janela rolling de 4 meses via `defaultBackfillRange(now)` em `src/lib/sync-window.ts`.
- Tabela "Desempenho dos seus anúncios" V1.1: compare delta inline, SKU abaixo do título, busca SKU funcional (`/api/metrics` ganhou branch SKU via `Order/OrderItem`).
- Sidebar reestruturado: "Análise de Anúncios" → "Dashboard" hub (`/dashboard`). `/analise` movido pra `/dashboard/anuncios`.
- Campanhas + Vendedores: CRUD completo em `/dashboard/campanhas` e `/dashboard/vendedores`. Schema novo (`Seller`, `Campaign`, `CampaignSeller`, `CampaignItem`, migration `20260511175553_add_campaigns`). Filtro de campanha em `/dashboard/anuncios` via `campaignId` (resolve pros SKUs via `CampaignItem`).
- `SALE_STATUSES = {paid, cancelled, partially_refunded}` — `partially_refunded` é venda real, bate com painel ML (~0,08% diff).
- Items só com visitas em `DailyItemMetric` via `injectVisitsOnlyItems` — toggle "Incluir sem vendas" na tabela.
- `npm run site` (concurrently) sobe dev + ngrok.
