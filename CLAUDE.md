# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## ⚠️ Next.js 16 — read first

This is **Next.js 16 + React 19.2** (see `package.json`). It is *not* the Next.js most training data covers. Before writing route/layout/middleware code, consult `node_modules/next/dist/docs/01-app/` (the docs are bundled). Specifically:

- `params`, `searchParams`, `cookies()`, `headers()`, `draftMode()` are **all async** (Promises). Always `await` them.
- `PageProps<'/path'>`, `LayoutProps<'/path'>`, `RouteContext<'/path'>` are **globally available** types — no imports.
- `middleware.ts` is kept (Auth.js v5 requires the edge runtime). The new `proxy.ts` convention runs on Node and is **not** a drop-in replacement.
- Tailwind is **v4** with CSS-first config (see `src/app/globals.css`); there is no `tailwind.config.ts`.
- `next lint` is removed — run ESLint directly (`npx eslint .`).
- Turbopack is the default dev/build engine.

## Commands

```bash
npm run dev          # dev server (Turbopack) at http://localhost:3000
npm run site         # dev + ngrok bundled via concurrently (ML OAuth needs HTTPS)
npm run build        # production build
npm run start        # serve production build
npm run lint         # ESLint (next lint is removed in v16; this script just runs `eslint`)

npx prisma migrate dev --name <name>   # create+apply a new migration in dev
npx prisma migrate reset               # nuke local SQLite DB and re-apply + seed (dangerous)
npx prisma generate                    # regenerate the Prisma client into src/generated/prisma
npx prisma db seed                     # run prisma/seed.ts (idempotent — recreates demo data)
npx prisma studio                      # GUI to inspect dev.db

# Debug / one-shot scripts (scripts/*.ts, run via tsx)
npx tsx scripts/inspect-counts.ts                    # row counts + status breakdown
npx tsx scripts/inspect-period.ts <from> <to>        # dashboard totals for a date range
npx tsx scripts/inspect-items-period.ts <from> <to>  # per-item ranking for a range
npx tsx scripts/force-sync.ts [accountId] [backfill|incremental]   # sync via CLI (bypasses dev server — useful when Turbopack holds stale Prisma client)
```

Demo credentials after seeding: **`bruen@ecomerceg.app` / `demo1234`**.

There is no test runner configured.

## How to resume a session

1. `npm run site` — sobe dev (3000) + ngrok (`https://tacky-entity-zombie.ngrok-free.dev`) juntos. `Ctrl+C` derruba os dois.
2. Login `bruen@ecomerceg.app` / `demo1234`.
3. Conta ML `Bruen` (user_id `161150555`) já conectada e populada. Hub em `/dashboard`; análise de vendas em `/dashboard/analise-geral-de-anuncios`; análise por campanha em `/dashboard/analise-de-campanhas`.
4. Pra debug: scripts em `scripts/` (ver Commands acima).

## Architecture

### Stack
Next.js 16 (App Router) · TypeScript · Tailwind v4 · shadcn/ui · Recharts · Prisma 7 + SQLite · Auth.js v5 (`next-auth@beta`).

### Route layout
The App Router uses **two route groups** that share `app/layout.tsx` (HTML shell + Toaster):

- `src/app/(auth)/…` — `/login`, `/signup`. Centered card layout, no sidebar, no session required.
- `src/app/(app)/…` — todas as páginas autenticadas. Layout do grupo chama `auth()` e `redirect("/login")` se não houver sessão, depois renderiza `<AppSidebar/>` + conteúdo. Envolve children em `<AuthSessionProvider/>` pra que `signOut()` funcione em client components. Mapa de rotas (válido em 2026-05-26):
  - `/` — home / dispatcher de onboarding.
  - `/dashboard` — hub de relatórios (2 cards: Análise Geral, Análise de Campanhas).
  - `/dashboard/analise-geral-de-anuncios` — dashboard analítico de vendas (era `/dashboard/anuncios`).
  - `/dashboard/analise-de-campanhas` — vendas reais × planejadas por campanha.
  - `/gestao` → `/gestao/comercial` → `/gestao/comercial/campanhas` (lista + nova + detalhe), `/gestao/comercial/campanhas/anuncios/[id]` (publicação ML), `/gestao/comercial/vendedores` (CRUD), `/gestao/comercial/projeto` + `/gestao/comercial/projeto/produtos-novos[/id]` (planejamento de SKUs novos).
  - `/integracoes` — accordion de providers (ML / Tiny / Shopee).
  - `/configuracoes` → `/configuracoes/conta`, `/configuracoes/equipe` (convites + permissões), `/configuracoes/home`.
  - `/perfil`, `/convite/[token]` (público, aceitar convite).

`middleware.ts` enforces the same auth gate at the edge using `authConfig` from `src/auth.config.ts`. The matcher excludes `api/auth`, static assets, and files with extensions.

### Auth (Auth.js v5)
- `src/auth.config.ts` — **edge-safe** config (no Prisma import). Used by `middleware.ts`. Owns só o `authorized` callback (redirect rules + paths públicos `/login`, `/signup`, `/convite/*`).
- `src/auth.ts` — full config. Importa Prisma + bcrypt, adiciona o `Credentials` provider, e define os callbacks `jwt`/`session` (têm acesso a DB). Exporta `handlers`, `auth`, `signIn`, `signOut`.
- Helpers reusáveis em `src/lib/account-scope.ts` (`requireSessionWith`, `isSellerRestricted`, `sellerScopeCampaignIds`) — todo endpoint REST usa.
- `src/app/api/auth/[...nextauth]/route.ts` — re-exports `handlers.GET` / `handlers.POST`.
- `src/app/api/signup/route.ts` — bcrypt-hashes password, cria Account nova + User OWNER em transação.
- `src/types/next-auth.d.ts` — augmentation que adiciona `id`, `accountId`, `role`, `permissions`, `linkedSellerId`, `active` ao `Session.user` e ao JWT.

Quando adicionar novos endpoints/server pages, import `auth` from `@/auth` (NOT `@/auth.config`).

### Multi-tenancy (Account + permissões granulares)

**Arquitetura**:
- `Account` é o container organizacional. Toda data table tenant-scoped (`IntegrationAccount`, `Seller`, `Campaign`, `Project`) tem `accountId` apontando aqui.
- `User` pertence a uma Account via `accountId` + tem `role` (`OWNER` ou `MEMBER`) + `permissionsJson` (mapa `{[key]: boolean}`) + `linkedSellerId` opcional + `active`.
- OWNER tem todas as permissões implicitamente (helper `hasPermission` curto-circuita).
- MEMBER lê de `permissionsJson` — keys definidas em `src/lib/permissions.ts` (`PERMISSION_KEYS`).

**Fluxo de convite** (sem email — manual via link):
1. OWNER abre `/configuracoes/equipe`, clica "Convidar funcionário" → preenche nome + permissões + linkedSeller opcional → backend cria `Invitation` com token único + retorna `/convite/[token]` copiável.
2. Funcionário abre o link, vê nome/permissões/Account, define email+senha → POST `/api/invitations/accept/[token]` cria `User` MEMBER na mesma Account, marca Invitation como aceita.
3. Funcionário loga normalmente em `/login`.

**Permissões granulares** (boolean flags em `permissionsJson`):
- Análise: `ver_dashboard_vendas`
- Campanhas: `ver_campanhas`, `criar_campanha`, `editar_campanha`, `deletar_campanha`, `publicar_anuncio_ml`
- Projetos: `ver_projetos`, `editar_projetos`
- Vendedores: `ver_vendedores`, `editar_vendedores`
- Integrações: `ver_integracoes`, `conectar_integracao`, `desconectar_integracao`, `sincronizar`
- Equipe: `ver_equipe`, `gerenciar_equipe`
- Escopo de dados: `restrito_ao_proprio_vendedor` (boolean) — quando ligada, todas as queries filtram pelo `linkedSellerId` (campanhas via `CampaignSeller`, IntegrationAccounts via `responsibleSellerId`).

**Session shape**: `session.user` carrega `accountId`, `role`, `permissions`, `linkedSellerId`, `active`. JWT callback em `auth.ts` re-hidrata do DB em 2 cenários: (a) `trigger === "update"` (via `session.update()` client-side), (b) token legado sem `accountId` (cobre migration in-flight pra usuários já logados).

**Stale permissions**: quando OWNER muda permissões de um MEMBER, o JWT dele ainda tem as antigas até logout/login (decisão de não ler DB toda request por custo). UI mostra hint "funcionário precisa relogar". Pra refresh em tempo real, MEMBER pode chamar `session.update()` no client — dispara re-hidratação.

**Páginas/APIs server-side**: cada endpoint sensível usa `requireSessionWith(session, "permKey")` de `account-scope.ts` (retorna 401/403 padronizado). Server pages checam via `sessionHas(...)` + `redirect("/")`. Sidebar gata items pelo prop `visibility` calculado no `(app)/layout.tsx`.

**Filtro de escopo**: `sellerScopeCampaignIds(user, prisma)` retorna `null` (sem restrição) ou array de campaignIds permitidos (interseccionado com filtros do request). Usado em `/api/metrics`, `/api/metrics/items`, `/api/campaigns`, `/api/campaigns/analytics*`.

**Sprint 1/2 done (2026-05-25)**: schema migrado (2 migrations: `add_accounts_and_invitations` + `require_account_scoping`); ~30 APIs refatoradas pra `accountId`; UI completa (`/configuracoes/equipe` + `/convite/[token]`); enforcement server-side em todas as rotas críticas; sidebar gating funcionando.

### Database (Prisma 7 + SQLite)

The Prisma client uses the **new generator** (`provider = "prisma-client"`) and emits TypeScript files into `src/generated/prisma/`. Always import via `@/lib/prisma` (singleton) — don't `new PrismaClient()` elsewhere.

**Driver adapter is mandatory.** The new client does not accept `datasourceUrl` or auto-load the URL — it requires either a driver adapter or `accelerateUrl`. We use `@prisma/adapter-better-sqlite3` (`PrismaBetterSqlite3`, lowercase `s`). `src/lib/prisma.ts` strips the `file:` prefix from `DATABASE_URL` before passing it to the adapter. The seed script (`prisma/seed.ts`) constructs its own client the same way — copy that pattern for any other standalone scripts.

**SQLite does not support `enum`.** Provider and status are stored as strings; the allowed values + labels live in `src/lib/integrations.ts` (`IntegrationProvider`, `IntegrationStatus`, `PROVIDER_LABELS`, `MULTI_ACCOUNT_PROVIDERS`). When adding a new provider, update that file, not the Prisma schema.

Schema overview:
- `User` ↔ `IntegrationAccount` (1:N) — a user can have **multiple accounts per provider** (uniqueness is `(userId, provider, externalAccountId)`). This is intentional — Mercado Livre and Shopee support multi-account; Tiny ERP doesn't (enforced in TS via `MULTI_ACCOUNT_PROVIDERS`).
- `IntegrationAccount` ↔ `Order` ↔ `OrderItem` — raw sync data. `Order.rawJson` keeps the original payload for debugging.
- `IntegrationAccount` ↔ `DailyMetric` — pre-aggregated rows keyed by `(accountId, date, sku)`. `sku = null` means "all SKUs aggregated for that day". Derived metrics (`avgPrice`, `conversion`) are **not** stored — they're computed at query time in `src/lib/metrics.ts` (`pointWithDerived`, `totalsFromSeries`).

The dashboard `/api/metrics` route reads `DailyMetric` and aggregates across all of the user's accounts (or one specific `accountId`). It does **not** touch `Order`/`OrderItem` directly — those are the source of truth, `DailyMetric` is the read model. Whatever sync job we add for Mercado Livre must populate `DailyMetric` after upserting orders.

### Sidebar (`src/components/app-sidebar.tsx`)
4 itens: Home / Dashboard / Gestão / Integrações. Active state via `pathname.startsWith(item.href)` cobre sub-rotas. Sidebar usa tokens `--sidebar-*` (azul navy em ambos modos) — não os de `--card`.

### Dashboard (`/dashboard`)
Hub de relatórios com 2 cards: **Análise Geral de Anúncios** (`/dashboard/analise-geral-de-anuncios`, antes `/dashboard/anuncios`) e **Análise de Campanhas** (`/dashboard/analise-de-campanhas`, real vs planejado por campanha). Campanhas/Vendedores moveram pra `/gestao/comercial`.

### Campaigns (`/gestao/comercial/campanhas` + `/gestao/comercial/vendedores`)
Campanha = planejamento comercial pra um produto/família (ex.: "Acabamento C40") com data início/fim, status (`em_aberto`/`em_andamento`/`finalizada`), vendedores (M:N via `CampaignSeller`) e items (SKU + título + preço venda + preço promo + custo). Status manual, datas obrigatórias. Items são **planejados** (não anúncios existentes no ML); ganham `externalItemId` futuramente quando publicação ML for implementada.

- Schema: `Seller`, `Campaign`, `CampaignSeller`, `CampaignItem` (migration `20260511175553_add_campaigns`). Status como string + helpers em `src/lib/campaigns.ts` (`CAMPAIGN_STATUSES`, `CAMPAIGN_STATUS_LABELS`, `computeMargin`).
- API: `/api/sellers`, `/api/sellers/[id]`, `/api/campaigns`, `/api/campaigns/[id]` (PATCH aceita `items` array → replace-all dentro de transação), `/api/campaigns/[id]/items[/itemId]` (per-item).
- Soft-delete em `Seller.active`: vendedor desativado some da lista mas campanhas mantêm referência (UI mostra "(inativo)").
- UI: lista com filtros status/vendedor; form de criação reusa `CampaignForm` (também usado pelo detalhe via `CampaignDetail`). Items table inline editável; "Colar SKUs" abre dialog com textarea pra paste em massa.
- **Filtro em `/dashboard/analise-geral-de-anuncios`** via dropdown "Campanha" (carregado server-side na page). `/api/metrics` e `/api/metrics/items` aceitam `campaignId=X`; resolvem pros SKUs distinct de `CampaignItem` e usam o mesmo branch SKU. Interseção com `sku=` quando ambos vêm. Período do dashboard continua independente das datas da campanha (decisão de UX).
- **Publicação no ML**: `/gestao/comercial/campanhas/anuncios/[id]` é a tela de criação/edição de anúncio por item. Subrotas REST: `/api/campaigns/[id]/items/[itemId]/ads` (CRUD do payload), `/publish` (POST → cria item no ML, usa estoque do Tiny com fallback pra `availableQuantity`), `/clip` (upload de clip — experimental, vide memory `project_ml_publish_blocker`).

### Vendedor responsável por integração
`IntegrationAccount.responsibleSellerId` (nullable FK pra `Seller`) atribui um vendedor responsável por cada conta conectada. UI em `/integracoes` mostra `<ResponsibleSellerSelect/>` por card (cliente → PATCH `/api/integrations/accounts/[id]`). Filtro VENDEDOR em `/dashboard/analise-geral-de-anuncios` traduz pra `accountIds` via `resolveAccountIds({ sellerId })` e intersecciona com filtro de Loja quando ambos setados.

### Análise Geral de Anúncios (`/dashboard/analise-geral-de-anuncios`)
A tela analítica vive em `src/app/(app)/dashboard/analise-geral-de-anuncios/`:
- `dashboard.tsx` is the client-side state owner: period preset + custom range + compare option + SKU + selected metric keys (max 2). Debounces SKU input by 300ms, then refetches `/api/metrics`.
- Period math (presets, custom range, "previous period"/"year ago" comparisons) lives in `src/lib/period.ts`. The API receives plain `from`/`to`/`compareFrom`/`compareTo` ISO date strings — no business logic in the route.
- Metric definitions (label, unit format, chart color) are centralized in `src/lib/metrics.ts`. Adding a new metric = adding to `METRIC_KEYS`/`METRICS` + extending `DailyMetric`/aggregation if it's a fresh data point.
- Chart: clicking a `MetricCard` toggles its key in `selectedMetrics`. With 2 metrics, the chart uses dual Y axes (left/right). With 0, it shows the empty-state hint.

### Mercado Livre — OAuth + Sync

**Public HTTPS is required.** ML refuses `http://localhost`. In dev we tunnel with ngrok using a reserved static domain (free tier allows 1):

```bash
ngrok http --domain=<your-domain>.ngrok-free.app 3000
```

`.env` keys (`ML_REDIRECT_URI`, `NEXT_PUBLIC_APP_URL`) must point at that HTTPS domain, and the same redirect URI must be registered in the ML developer panel exactly. If they don't match, ML returns `invalid_redirect_uri`.

#### OAuth flow (PKCE, S256)

- `src/lib/mercadolivre.ts` — `generatePkcePair()`, `generateState()`, `buildAuthorizeUrl()`, `exchangeCodeForToken()`, `refreshAccessToken()`. All env reads go through `requireEnv` so missing config fails loudly with a Portuguese error.
- `POST /api/integrations/mercadolivre/connect` — pre-creates an `IntegrationAccount` row with status `AWAITING_CONFIG`, stores `oauthState` + `oauthCodeVerifier`, and uses a **placeholder `externalAccountId = "pending:<state>"`** so the row doesn't collide with the `(userId, provider, externalAccountId)` unique index when the user has other ML accounts. Returns `{ authorizeUrl }`. The authorize URL is built **before** any DB write so a missing env doesn't leave orphan rows. Cleanup script for any stragglers: `npx tsx scripts/cleanup-pending.ts`.
- `GET /api/integrations/mercadolivre/callback` — looks up the account by `oauthState`, exchanges `code + verifier` for tokens, then either updates the row (replacing the placeholder with the real `user_id`) or merges into a previously-linked row of the same ML account. On failure the row goes to `ERROR` with `lastSyncError`. Always redirects to `/integracoes` with `?connected=1` or `?error=...` (the `<CallbackToast/>` client component on that page surfaces it via sonner).

#### Authenticated requests (`src/lib/ml-fetch.ts`)

`mlFetch(account, path, init?)` wraps every call to the ML API:

- Refreshes the access token if `tokenExpiresAt` is within 60s of expiry, persists the new tokens.
- On `401`: refresh + retry once. If that fails, marks the account `status = "ERROR"` with a "reconecte" hint and throws `MlFetchError`.
- On `429`: respects `Retry-After` (clamped 1–30s) and retries once.
- All other failures throw `MlFetchError(message, status, body)` so the caller can produce a useful error.

**Always use `mlFetch` for ML API calls — never `fetch` directly.** It owns the token lifecycle.

**Date anchor for daily aggregation:** `Order.paidAt = order.date_closed ?? order.date_created`. ML leaves `date_closed = null` for orders that are paid but not yet closed (still in transit), so falling back to `date_created` is required — without it, `rebuildDailyMetrics` would skip those orders and the dashboard would show zero. Debug with `npx tsx scripts/inspect-orders.ts`.

#### Sync job (`src/lib/sync/mercadolivre.ts`)

`syncAccount(accountId, opts)` onde `opts = { mode: "backfill" } | { mode: "incremental", sinceUpdatedAt }`:

1. Validate account is `CONNECTED` with tokens. Run `pruneOldData` (Order/DailyMetric/DailyItemMetric > 180d). Resolve janela visível via `defaultBackfillRange(now)` (`src/lib/sync-window.ts`) — primeiro dia do mês_atual−3 até ontem, em APP_TZ.
2. Fetch orders:
   - **Backfill**: `fetchOrdersBackfill` pagina `/orders/search?order.date_created.from=…&to=…` com `sort=date_desc`. Quando `paging.total > 1000`, faz **binary subdivide** em dias e recurse — janela final sempre fica em ≤ 1000 orders cabíveis. Base case patológico (1 dia + >1000): flagga `hitOrdersCap`.
   - **Incremental**: `fetchOrdersIncremental` pagina `/orders/search?order.date_last_updated.from=<sinceUpdatedAt-1h>` — só orders alteradas/novas desde o último sync (overlap de 1h pra cobrir flight). Cap=1000; se estourar, flagga `hitOrdersCap` (raro; user faz backfill manual via `?mode=backfill`).
3. `upsertOrders` upserta orders e devolve `touchedDays: Set<string>` — dayKeys do paidAt antigo (do DB) + paidAt novo. Cobre paidAt shift entre status (ex.: paid → cancelled em outro dia).
4. Calcular union de items que venderam na janela visível (DB) + todos os items do seller (`fetchSellerItemIds`, sem filtro de status — pausados/closed/under_review também recebem visitas no painel ML). Multiget `/items?ids=…&attributes=id,title,thumbnail,permalink,status` (até 20/req) → upsert em `MlItem`. Items sem retorno usam título do `OrderItem` como fallback.
5. Per-item visits: `/items/{id}/visits/time_window?last=N&unit=day` paralelizado com `p-limit(5)` — `time_window` retorna N dias em 1 call por item, então cobrir a janela toda (~120 dias) não custa mais que cobrir 30. Failures por item são engolidas.
6. Rebuild metrics:
   - **Backfill**: `rebuildMetrics` na janela inteira, idempotente (deleteMany + createMany). Pré-popula com zero pros dias sem vendas (chart precisa de continuidade).
   - **Incremental**: `rebuildMetricsPartial(touchedDays)` faz delete+create **só nos dayKeys do set**, preservando métricas dos dias não tocados. Evita o pattern "synced com zero" que antes fossilizava dias antigos.
7. Ambos populam:
   - `DailyMetric` (account-level): grossSales = sum(`Order.totalAmount`), com frete, igual painel ML; visits agregadas cross-itens.
   - `DailyItemMetric` (per-item): grossSales = sum(`unitPrice × quantity`), sem frete; só items que venderam recebem linha.
8. Update `account.lastSyncAt`. On any throw, save the message to `account.lastSyncError` and rethrow.

`SyncResult` ganhou campo `mode` (`"backfill"` | `"incremental"`) pro caller saber o que rodou.

**Discrepância intencional grossSales**: cards usam `Order.totalAmount` (com frete), tabela "Desempenho dos seus anúncios" usa `unitPrice × quantity` (sem frete — não dá pra splitar frete entre items do mesmo pedido). Soma da coluna pode ficar levemente abaixo do card.

**`SALE_STATUSES = {paid, cancelled, partially_refunded}`** — `partially_refunded` é venda real (cliente recebeu, manteve, ML reembolsou parcial). Entra em `grossSales` mas NÃO em `cancelledSales` (cancelled bucket é gated por `status === "cancelled"` apenas). Sem essa inclusão, "Quantidade de Vendas" fica ~0,4% abaixo do painel ML (validado 11/05/2026: 7.733 vs 7.727, diff 0,08%).

**Drift residual vs painel ML (~4% em cancelados)**: o painel mostra um valor menor de "canceladas/devolvidas" do que somar `Order.totalAmount` dos status=cancelled. Validamos várias hipóteses (refund amount, exclusão por cancel_detail.group=fraud, exclusão por tag) — nenhuma bate exato. ML aplica filtros internos não documentados (provavelmente exclusão de mediations específicas + cálculo de refund efetivo). Decisão: aceitar drift, documentar.

**SKU-level `DailyMetric`**: ainda não — search SKU em `/dashboard/analise-geral-de-anuncios` filtra a tabela de items via OrderItem.sku → distinct externalItemId, mas DailyMetric continua só account-level.

**Visits denominator:** the visits set is the union of (a) items that had at least one order in the window and (b) **all** items of the seller regardless of status (`/users/{user_id}/items/search`, sem filtro de status, paginated 100 at a time via `fetchSellerItemIds`). Items paused/closed/under_review também recebem visitas no painel ML; filtrar `status=active` (como fazíamos até 13/05/2026) deixava 0.5–2% das visitas de fora. O drift residual hoje (~0.6%) vem de items deletados antes do sync, que somem completamente de `/items/search` — só seriam recuperáveis via `/users/{id}/items_visits/time_window` (user-level visits, sem granularidade per-item). Concurrency 5 via `p-limit` (`VISITS_CONCURRENCY` em `mercadolivre.ts`).

**Items só com visitas (sem vendas)**: `rebuildMetrics` e `rebuildMetricsPartial` chamam `injectVisitsOnlyItems` após `applyOrdersToBuckets`. Pra cada item com `visits > 0` num dayKey aceito, cria entry em `itemBuckets` com zero em sales/orders/units. Resultado: `DailyItemMetric` ganha rows pra union(items que venderam, items visitados). Tabela "Desempenho dos seus anúncios" tem toggle "Incluir sem vendas" (default OFF) que mostra os anúncios mortos pra auditar conversão zero.

#### Sync trigger

`POST /api/integrations/mercadolivre/sync` body `{ accountId, mode? }`. Sem `mode`, resolve adaptativamente: `incremental` se a conta tem `lastSyncAt`, `backfill` se for a primeira sincronização. Override explícito: `mode: "backfill"` força reprocesso total da janela rolling de 4 meses (lento mas corrige drift). Has an in-memory `Map<accountId, Promise>` lock so duplicate clicks are deduplicated within the same Node process. Returns `{ ordersSynced, uniqueItems, daysAggregated, fromDate, toDate, mode, hitOrdersCap, deduped? }`.

The `<SyncButton/>` on `/integracoes` calls this endpoint, toasts the result, and `router.refresh()` so `lastSyncAt` updates immediately.

#### Cron diário (`src/lib/sync/scheduler.ts` + `src/instrumentation.ts`)

`node-cron` registra `0 6 * * *` (06:00 BRT) no boot do servidor Next via `instrumentation.register`. `runAllSyncs` itera `IntegrationAccount` `CONNECTED MERCADO_LIVRE` **sequencialmente** (evita estouro cross-account de rate limit do app ML) e escolhe `mode` adaptativo via `lastSyncAt`. Erros são logados (`console.error`), loop não interrompe. Flag módulo-level `started` evita duplo registro em hot-reload do dev.

Limitação: se o servidor estiver desligado às 06:00 BRT, perde o slot do dia. Migração pra Vercel Cron / Inngest fica V2 quando subir em prod serverless. Teste: trocar `DAILY_CRON` em `scheduler.ts` pra `"*/2 * * * *"`, rodar `npm run dev` por 5 min, ver 2 execuções no log.

### Tiny ERP — OAuth v3 + busca de produtos

API v3 (OAuth 2.0 via Keycloak da Olist). Espelha o esqueleto do Mercado Livre.

- `src/lib/tiny.ts` — constants (authorize/token/api URLs), PKCE/state re-exportados de `mercadolivre.ts`, `buildAuthorizeUrl`, `exchangeCodeForToken`, `refreshAccessToken`, `decodeJwtSub` (extrai `sub` do `id_token` como `externalAccountId`).
- `src/lib/tiny-fetch.ts` — `tinyFetch(account, path)` com auto-refresh em 401 e retry em 429, mesmo padrão de `mlFetch`.
- `POST /api/integrations/tiny/connect` — single-account: rejeita 409 se já existe `TINY_ERP` CONNECTED/AWAITING_CONFIG do user.
- `GET /api/integrations/tiny/callback` — troca code, decode JWT sub, merge se reconectar, redireciona pra `/integracoes?connected=1`.
- `GET /api/integrations/tiny/products?q=…&limit=20` — proxy autenticado pra `/produtos?nome=…` da Tiny v3. Retorna `{ items: [{ id, sku, name }] }`. Erro 400 com mensagem "Conecte o Tiny ERP em /integracoes" quando não há conta CONNECTED.
- `src/components/sku-search-input.tsx` — autocomplete debounced (300 ms, min 2 chars) usado no dialog "Adicionar SKU" de `/gestao/comercial/projeto/produtos-novos/[id]`. Clique no item → snapshot `sku`+`name` direto pro `ProjectItem`. Hint linkando `/integracoes` quando Tiny desconectado.

Scope OAuth: `openid offline_access` — `openid` retorna `id_token` (pra extrair `sub`), `offline_access` garante `refresh_token` (Keycloak não retorna sem). PKCE S256 ativo. Redirect URI cadastrada no painel Tiny precisa bater EXATO com `TINY_REDIRECT_URI` (HTTPS via ngrok em dev).

### Environment

```env
DATABASE_URL="file:./dev.db"
AUTH_SECRET="<openssl rand -base64 32>"
AUTH_TRUST_HOST="true"
ML_CLIENT_ID=""
ML_CLIENT_SECRET=""
ML_REDIRECT_URI="http://localhost:3000/api/integrations/mercadolivre/callback"
TINY_CLIENT_ID=""
TINY_CLIENT_SECRET=""
TINY_REDIRECT_URI="http://localhost:3000/api/integrations/tiny/callback"
NEXT_PUBLIC_APP_URL="http://localhost:3000"
```

`prisma.config.ts` does `import "dotenv/config"`, so Prisma CLI commands pick up `.env` without the `--env-file` flag. Auth.js reads `AUTH_SECRET` directly from `process.env`.

## Per-user data scoping (audit checklist)

Every endpoint that touches user data **must** filter by `session.user.id` before querying. The current implementation does — keep it that way when adding new routes.

| Surface | Where it scopes |
|---|---|
| `/integracoes` (page) | `prisma.integrationAccount.findMany({ where: { userId: user.id } })` |
| `/dashboard/analise-geral-de-anuncios` (page) | `prisma.integrationAccount.findMany({ where: { userId: user.id, status: "CONNECTED" } })` |
| `GET /api/metrics` | `accountFilter: { userId: opts.userId }` (`src/app/api/metrics/route.ts`) |
| `POST /api/integrations/mercadolivre/connect` | creates with `userId: session.user.id` |
| `GET  /api/integrations/mercadolivre/callback` | `findFirst({ where: { userId, oauthState } })` |
| `POST /api/integrations/mercadolivre/sync` | rejects `account.userId !== session.user.id` with 404 |
| `DELETE /api/integrations/accounts/[accountId]` | rejects `account.userId !== session.user.id` with 404 |

Pattern for "not found vs forbidden": always return 404 when ownership doesn't match — don't reveal that the row exists in someone else's account.

## Seed and demo data

`prisma/seed.ts` only creates the demo user (`bruen@ecomerceg.app` / `demo1234`). **No fake integration accounts or metrics.** Connecting a real ML account and clicking "Sincronizar" is the only way to populate `Order`/`OrderItem`/`DailyMetric`.

To wipe stale fake data from a pre-existing dev.db (the seed used to create a `Loja Demo ML` with `externalAccountId = "demo-ml-001"`):

```bash
npx tsx scripts/wipe-fake-data.ts
```

That script only deletes accounts where `externalAccountId = "demo-ml-001"` — it never touches a real account (whose externalAccountId is the numeric ML user_id).

## Git push policy

Auto-push foi removido em 2026-05-26 — não há mais hook automático. Commits e pushes são feitos manualmente.

- Owner: `RenanDuraesCruz/ecomerceg` (privado).
- Nunca commite arquivos com segredos (`.env*`, `*.pem`, OAuth tokens reais). `.env*` e `*.db` estão gitignored.
- Não rode `git push` sem o usuário ter pedido — push é ação destrutiva (visível pra outros, hard to revert). Confirme antes.
- Pra commits sem mensagem útil, prefira não criar o commit.

## Conventions

- Server Components by default; add `"use client"` only when you need state, effects, or browser APIs (period picker, sidebar toggle, dashboard, signup/login forms, dropdowns).
- Path alias `@/*` → `src/*`. Use it for all internal imports (including `@/generated/prisma/client`).
- Toasts via `sonner` (already mounted in `app/layout.tsx`). Use `toast.error` / `toast.success` from `"sonner"`.
- All UI text is in **Portuguese (pt-BR)**.

### shadcn/ui — base-ui registry, not Radix

The components in `src/components/ui/` come from the new shadcn registry built on `@base-ui/react`. **`asChild` does not exist** — use `render={<Element />}` instead:

```tsx
// ✗ Wrong (this is the Radix-era API)
<Button asChild><Link href="/x">Go</Link></Button>

// ✓ Right
<Button render={<Link href="/x" />}>Go</Button>
```

The same applies to `DialogTrigger`, `PopoverTrigger`, `DropdownMenuTrigger`, etc. Children of the trigger become the *contents* of the rendered element.

## Recent changes (concise log)

Tracks evergreen deltas only; for details see git log and `~/.claude/plans/`.

- **v0.1.7 / 2026-05-26 — Inclusão de Perfis Secundários**:
  - **UI gating de permissões** completo. Server pages calculam booleans (`canCreate`, `canEdit`, `canDelete`, `canPublish`, etc.) via `sessionHas(...)` e passam como props pros client components. Padrão aplicado em: `/gestao/comercial/vendedores` (`editar_vendedores`), `/integracoes` (`conectar_integracao`/`desconectar_integracao`/`sincronizar`), `/gestao/comercial/projeto/produtos-novos` lista + detalhe (`editar_projetos`, `criar_campanha`), `/gestao/comercial/campanhas/anuncios` lista + detalhe (`editar_campanha`, `deletar_campanha`, `publicar_anuncio_ml`). Botões/dropdowns/drag-handles **somem** quando sem permissão. Forms inteiros viram readonly via `<fieldset disabled={!canEdit}>` no `CampaignForm` + `CampaignItemAdDialog` (com `<div overflow-y-auto>` por fora pra preservar a rolagem — fieldset em flex container quebra `flex: 1`).
  - **Onboarding banner inteligente**: `account-form.tsx` distingue 3 estados — "preencha X campos pendentes" vs "todos preenchidos, clique em Salvar pra liberar" vs liberado. Antes mostrava "0 campos pendentes" quando user terminava de digitar mas ainda não tinha salvado (bug visual). Toast de erro agora extrai `issues.fieldErrors` do Zod e mostra qual campo falhou (em vez do genérico "Dados inválidos").
  - **Signout cross-origin (ngrok)**: `signOut({ callbackUrl: "/login" })` voltava `http://localhost:3000` em algumas combinações Next 16 + Auth.js v5 beta + reverse proxy. Trocado pra `await signOut({ redirect: false }); window.location.href = "/login";` em `sign-out-button.tsx` e `user-menu.tsx` — caminho relativo respeita o origin atual.
  - **Auto-push removido**: hook Stop em `.claude/settings.json` deletado; `scripts/auto-push.sh` e `.claude/auto-push.log` removidos. Commits/pushes agora são manuais.

- **Multi-tenancy / 2026-05-25**:
  - **Account + permissões granulares** introduzidos. Cada usuário existente virou OWNER da própria Account (migrations `add_accounts_and_invitations` + `require_account_scoping`). Todas as data tables tenant-scoped (`IntegrationAccount`, `Seller`, `Campaign`, `Project`) ganharam `accountId` obrigatório; uniques antigos `[userId, name]` continuam mas novos `[accountId, name]` agora valem.
  - **Convite via link manual**: OWNER gera em `/configuracoes/equipe`, copia link `/convite/[token]`, manda por WhatsApp. Funcionário aceita, define senha, vira MEMBER da Account.
  - **Permissões granulares** em `src/lib/permissions.ts` — 17 keys (incluindo `restrito_ao_proprio_vendedor` que filtra todas as queries pelo `linkedSellerId`).
  - **Endpoint enforcement** via `src/lib/account-scope.ts` (`requireSessionWith(session, perm)`) — 30+ APIs refatoradas.
  - **Server page gating** via `sessionHas` + `redirect("/")`; sidebar gating via prop `visibility` calculado em `(app)/layout.tsx`.
  - **Stale permissions**: JWT do MEMBER tem permissões antigas até logout/login. Token legado (sem accountId) auto-re-hidrata do DB no próximo request — usuário não precisa relogar pra migration kick in.

- **v0.1.6 / 2026-05-21**:
  - **Publicação de anúncios ML via API destravada** — modelo User Products (seller Bruen tem tag `user_product_seller`). Causa raiz descoberta com ajuda de devsupport ML: `title` NÃO deve ser enviado no POST /items pra UP sellers; ML deriva título do `family_name`. Sem isso, erro `body.invalid_fields [title]` opaco. Fix em `src/lib/ad-publish.ts` — `MlItemPayload` perdeu campo `title`, `buildMlItemPayload` seta `family_name` com o nome descritivo.
  - **`SELLER_PACKAGE_*` como atributos** (não só `shipping.dimensions`) — pra UP sellers, ML cause_id 5400 exige `SELLER_PACKAGE_HEIGHT/WIDTH/LENGTH/WEIGHT` no array `attributes`.
  - **Filtro de atributos fora-da-categoria** no publish endpoint — pega `validAttributeIds` via `/categories/{id}/attributes` + whitelist (`SELLER_SKU`, `SELLER_PACKAGE_*`, `ITEM_CONDITION`, `GTIN`, `EMPTY_GTIN_REASON`). Remove sobras de quando user trocou de categoria no dialog (evita "Attribute X is not valid for this category").
  - **Descrição em chamada separada** `POST /items/{id}/description` após criar item — ML ignora `description` no POST /items inicial. Erro não-fatal (anúncio já criado).
  - **`sale_terms` com garantia** — WARRANTY_TYPE (Garantia fábrica/vendedor/sem) + WARRANTY_TIME (valor + unidade). Novos campos no `CampaignItemAd` + migration `add_ad_warranty`.
  - **"Não se aplica" em atributos opcionais** — checkbox no header de cada atributo não-required; envia `{value_id: "-1"}` pro ML (formato oficial).
  - **Contador de chars no título** com `max_title_length` dinâmico da categoria (`/categories/{id}.settings.max_title_length`). Preparado pra Shopee usar outro endpoint.
  - **Garantia (tipo + prazo)** no dialog logo abaixo do bloco Envio.
  - **Removido do dialog**: campo Vídeo (YouTube), preço promocional, manual override de frete, PriceBandBadge, "(ML cobra de você)", "Próxima iteração: publicação no Mercado Livre.".
  - **Clip ML beta** — UI `ClipUploadSection` + backend `/api/campaigns/[id]/items/[itemId]/clip` (POST multipart, GET listar, DELETE) — proxy pra `POST /marketplace/items/{mlbId}/clips/upload` da ML. **Não testado empiricamente** ainda; status: experimental.
  - **Estoque do Tiny via webhook** — coluna `stock` + `stockUpdatedAt` em `TinyProduct`. Handler do webhook detecta eventos `estoque`/`saldo` e atualiza saldo direto do payload (sem extra call a `/estoque/{id}`). Botão "Sincronizar estoque" pra backfill manual (~35min pra 4k produtos, resumível). Tabela `TinyWebhookEvent` (FIFO 200 mais recentes) com SKU/saldo/delta pra debug. UI em `/integracoes` mostra status "Aguardando primeiro evento" / "X eventos · último Y min atrás (tipo)" + tabela últimos 30.
  - **Estoque na campanha read-only** — coluna "Estoque" na tabela de items vira `<TinyStockCell>` (substitui input manual), fetch via `/api/integrations/tiny/stock?skus=...`. Tooltip mostra "Tiny · atualizado dd/mm hh:mm".
  - **Publish usa Tiny stock** — `/api/campaigns/.../publish` lookup `TinyProduct.stock` por SKU, fallback pra `availableQuantity` quando SKU não está no Tiny.
  - **Calculadora de margem deduz `listCost`** (frete cheio Brasil) sempre — não `sellerCost`. ML aparenta subsidiar mas cobra do vendedor de forma indireta (decisão user).
  - **`resolveEffectivePrice` ignora `promoPrice`** — promo fica reservado pra uso futuro de promoções.
  - **WebhookUrlField** reativado em `/integracoes` (TINY_ERP), agora com texto orientando pra evento "lançamento de estoque".
  - **Endpoint privado simulador-de-custos ML** confirmado inacessível via OAuth (exige cookies de sessão navegador + csrf-token). Documentado em memória.
  - **Reverse engineering BaseLinker** revelou: app deles tem Silver Cert, mas user_product_seller tag aplicada na seller faz a API funcionar; o gargalo era app-level + payload com title. Sem necessidade de cert no nosso caso.

- **v4.0 / 2026-05-18**:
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

- **2026-05-12**:
  - Sidebar ganha **Cadastros** como 4º item. `/dashboard/campanhas/*` e `/dashboard/vendedores` movidos pra `/cadastros/*`. `/dashboard` fica só com Relatórios.
  - `IntegrationAccount.responsibleSellerId` (FK opcional pra Seller) — dropdown em `/integracoes` por card. Filtro VENDEDOR em `/dashboard/anuncios` (independente, intersecta com Loja). Migration `20260512170113_add_account_responsible_seller`.
  - Redesign visual: paleta azul navy (oklch hue 252) + laranja terracotta (hue 45, chroma 0.16), light + dark. Sidebar navy em ambos modos com item ativo laranja. Fontes: Manrope (heading) + Inter (body) via `next/font`. CardTitle e tabela com mais respiro (radius 0.5rem, row height 44px, columns em small-caps).

- **v0.2 / 2026-05-11**:
  - Sync ML refactored em `syncAccount(accountId, opts)` com `mode: "backfill" | "incremental"` adaptativo via `lastSyncAt`. Backfill com binary subdivide quando `paging.total > 1000`. Incremental usa `order.date_last_updated.from`. Rebuild parcial preserva dias não tocados. `p-limit(5)` em visits.
  - Cron diário `0 6 * * *` BRT via `node-cron` + `src/instrumentation.ts`.
  - Janela rolling de 4 meses via `defaultBackfillRange(now)` em `src/lib/sync-window.ts`.
  - Tabela "Desempenho dos seus anúncios" V1.1: compare delta inline, SKU abaixo do título, busca SKU funcional (`/api/metrics` ganhou branch SKU via `Order/OrderItem`).
  - Sidebar reestruturado: "Análise de Anúncios" → "Dashboard" hub (`/dashboard`). `/analise` movido pra `/dashboard/anuncios`.
  - Campanhas + Vendedores: CRUD completo em `/dashboard/campanhas` e `/dashboard/vendedores`. Schema novo (`Seller`, `Campaign`, `CampaignSeller`, `CampaignItem`, migration `20260511175553_add_campaigns`). Filtro de campanha em `/dashboard/anuncios` via `campaignId` (resolve pros SKUs via `CampaignItem`).
  - `SALE_STATUSES = {paid, cancelled, partially_refunded}` — `partially_refunded` é venda real, bate com painel ML (~0,08% diff).
  - Items só com visitas em `DailyItemMetric` via `injectVisitsOnlyItems` — toggle "Incluir sem vendas" na tabela.
  - `npm run site` (concurrently) sobe dev + ngrok.

## Open TODOs / backlog

- **Per-SKU `DailyMetric`** rollup persistido (branch SKU agrega on-the-fly hoje; pra muitas vendas, persistir resolveria).
- **Edge case incremental hit-cap** (>1000 orders updated em 1h): hoje flagga `hitOrdersCap` mas perde delta. Fix: time-split do incremental.
- **Vercel Cron / Inngest / BullMQ** quando sair de Windows local.
- **Bulk visits endpoint ML** (se `/items_visits?ids=` existir, reduz N calls/sync pra 1).
- **Multi-select** no filtro de loja em `/dashboard/analise-geral-de-anuncios`.
- **Encriptação at-rest** dos tokens ML no SQLite.
- **Conexões Shopee + Tiny ERP** (cards em `/integracoes`, falta integração).
- **Bug Turbopack + Prisma**: após `prisma migrate dev` é preciso reiniciar `npm run dev` (cliente stale quebra `createMany`). Mitigação: `npx tsx scripts/force-sync.ts` bypassa dev server.
- **Drift residual ~4% em cancelados vs painel ML** — aceitar (ML aplica filtros internos não documentados).
