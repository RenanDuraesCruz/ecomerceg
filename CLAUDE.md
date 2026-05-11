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
npm run dev          # start dev server (Turbopack) at http://localhost:3000
npm run build        # production build
npm run start        # serve production build

npx prisma migrate dev --name <name>   # create+apply a new migration in dev
npx prisma migrate reset               # nuke local SQLite DB and re-apply + seed (dangerous)
npx prisma generate                    # regenerate the Prisma client into src/generated/prisma
npx prisma db seed                     # run prisma/seed.ts (idempotent — recreates demo data)
npx prisma studio                      # GUI to inspect dev.db
```

Demo credentials after seeding: **`demo@ecomerceg.app` / `demo1234`**.

There is no test runner configured.

## Handoff & TODOs (sessão 2026-05-11)

### Onde paramos

Continuação direta da sessão 2026-05-08. Três entregas:

1. **V1.1 da tabela de anúncios** — `/api/metrics/items` aceita `compareFrom`/`compareTo`, devolve `compareItems[]` + `compareTotals`. Tabela `items-performance.tsx` renderiza mini-deltas (seta + % colorido) abaixo das 6 colunas numéricas (Vendas Brutas, Qtd. Vendas, Preço Médio, Unidades, Visitas, Conversão) quando há compare ativo. Cada row mostra `SKU: …` abaixo do MLB ID quando `OrderItem.sku` está populado. `/api/metrics` ganhou branch SKU (`loadSeriesBySku`) que agrega de `Order/OrderItem` direto — antes ficava zerado porque `DailyMetric.sku` é sempre null.
2. **Sync ML — modo adaptativo + window splitting + cron diário** — refactor grande em `src/lib/sync/mercadolivre.ts`. `syncAccount(accountId, opts)` agora aceita `opts = { mode: "backfill" } | { mode: "incremental", sinceUpdatedAt }`. Backfill usa binary subdivide quando `paging.total > 1000`. Incremental usa `order.date_last_updated.from` (delta sync) e rebuild **parcial** só dos `touchedDays`, preservando métricas de dias não tocados. `fetchVisitsByDay` ganha `p-limit(5)` pra acelerar (~50min → ~3min em 10 contas).
3. **Cron diário** — `src/lib/sync/scheduler.ts` registra `node-cron` em `0 6 * * *` BRT, itera contas CONNECTED sequencialmente, escolhe `mode` adaptativo via `lastSyncAt`. Boot em `src/instrumentation.ts` (convenção Next 16). Limitação: se servidor desligado às 06:00 BRT, perde o slot.

`npm run site` (script novo) sobe dev + ngrok juntos via `concurrently`.

### Plano de origem

`~/.claude/plans/certo-as-altera-es-funcionaram-piped-forest.md`.

### TODOs próxima sessão

- **Validar dados pós-backfill**: depois desta sessão, resetar `lastSyncAt` da conta Bruen pra null, clicar "Sincronizar" → deve disparar `mode: "backfill"`, esperar ~5-15min, confirmar via `npx tsx scripts/inspect-period.ts 2026-04-08 2026-04-23` que números batem com painel ML.
- **Edge case incremental hit-cap**: se >1000 orders atualizarem em 1h (raro), `fetchOrdersIncremental` flagga `hitOrdersCap` mas perde delta. V1.5: time-split do incremental (binary subdivide no `last_updated`) ou fallback automático pra backfill da janela rolling.
- **Cron drift no Windows**: testar se `npm run dev` mantém o cron vivo após hot-reload de arquivos. Se Turbopack derruba e re-registra, o `started` flag impede dupla execução; verificar no log que aparece só 1 `[scheduler] daily sync registrado` por boot.
- **Auto-push hook** continua rodando — pull antes de qualquer edit pra evitar conflito com o GitHub.

### Backlog (continua)

- **Per-SKU `DailyMetric`** rollup persistido — branch SKU em `/api/metrics` agrega on-the-fly, custo O(orders na janela com aquele SKU). Pra muitas vendas, repetir o passo 5 do `rebuildMetrics` agrupando por SKU resolveria.
- **Vercel Cron / Inngest / BullMQ** — V2 quando sair de Windows local.
- **Encriptação at-rest** dos tokens ML.
- **Bulk visits endpoint ML** — se `/items_visits?ids=` existir, dá pra reduzir N calls/sync pra 1.
- **Multi-select** no filtro de loja em `/dashboard/anuncios`.
- **Layout/cores** do dashboard.
- **Conexões Shopee + Tiny ERP**.

## Handoff & TODOs (sessão 2026-05-08)

### Onde paramos

- Sync ML real funcionando end-to-end: connect → callback → `syncAccount` → `DailyMetric`.
- Conta `Bruen` (ML user_id `161150555`) tem 1000 orders sincronizados, **R$ 63k+** em vendas, 18 dias com sales > 0 entre 09/04 e 26/04.
- Sync usa `sort=date_desc` (vendas mais recentes primeiro) e expõe flag `hitOrdersCap` quando bate o limite de 1000 do ML — surfaceado no toast do botão "Sincronizar".
- Multi-account, isolamento por user, filtro de loja em `/analise`, disconnect button — tudo no ar.
- Auto-push hook (`scripts/auto-push.sh`) commita+pusha em todo `Stop` turn pra `origin/main` em <https://github.com/RenanDuraesCruz/ecomerceg>.

Tunnel ngrok: `https://tacky-entity-zombie.ngrok-free.dev` → `http://localhost:3000`. Manda `ngrok http --url=https://tacky-entity-zombie.ngrok-free.dev 3000` em terminal separado.

### TODOs prioritários — sessão 2026-05-08, segunda parte

Os 4 TODOs originais foram resolvidos nesta sessão:

1. **✅ Divergência com painel ML (visits/conversion)** — único KPI que ainda divergia depois dos fixes #2/#3. Causa: `fetchVisitsByDay` só pegava items que tinham order na janela. Fix: nova helper `fetchActiveItemIds` (`/users/{id}/items/search?status=active`) e `syncAccount` faz union com items das orders. Vendas brutas / orders / unidades / cancelados continuam batendo. Cap de 1000 orders e per-SKU continuam no backlog.
2. **✅ Timezone fix raiz** — novo módulo `src/lib/tz.ts` (`APP_TZ = "America/Sao_Paulo"`, `toDateKey`, `startOfLocalDayFromKey`, `eachDayKeyInRange`, etc.). Todas as conversões data ↔ string passaram a usar APP_TZ via `Intl.DateTimeFormat`. Sem migration porque o server local já é BRT — `DailyMetric.date` existente segue compatível.
3. **✅ "Hoje" removido / ranges terminam ontem** — `PERIOD_PRESETS` sem `"today"`; 7d/15d/30d agora `[hoje−N, ontem]`; default do sync route idem.
4. **✅ Retenção 180d** — `RETENTION_DAYS` + `pruneOldData(accountId)` inline no início do `syncAccount`. Order cascadeia OrderItem.
5. **✅ Tabela "Desempenho dos seus anúncios" V1** — nova seção em `/analise` abaixo do chart. Schema novo: `MlItem` (snapshot de metadata via multiget `/items?ids=`) + `DailyItemMetric` (per-item per-day rollup). Sync foi refatorado: `fetchItemMetadata`, `fetchVisitsByDay` agora retorna `Map<itemId, Map<day,n>>`, `rebuildMetrics` popula os dois rollups. Endpoint `/api/metrics/items` agrega + ordena por grossSales desc. Componente `items-performance.tsx` com Table shadcn (imagem mlstatic via `Next/Image`, plataforma, conta, título-link, vendas, qtd, preço médio, %, unidades, visitas, conversão). `next.config.ts` adicionou `**.mlstatic.com` em `images.remotePatterns`. Migration: `20260508183420_add_per_item_metrics`. Validado: 78 items 01-07/05, soma R$ 34.478,92 (= card), top item 43,3%.

### TODOs próxima sessão — V1.1 da tabela de anúncios

Plano completo em `~/.claude/plans/ent-o-a-unidas-duas-quizzical-hedgehog.md`. Resumo dos 3 gaps reportados pelo usuário:

1. **Compare delta nas linhas da tabela** — quando `period.compare ≠ "none"`, cada uma das 6 colunas numéricas (`grossSales`, `ordersCount`, `avgPrice`, `unitsSold`, `visits`, `conversion`) ganha mini-delta abaixo do número (seta+% colorido), espelhando exatamente o `MetricCard`. `formatDelta` em `src/lib/format.ts:28` já existe.
   - Endpoint `/api/metrics/items`: aceitar `compareFrom`/`compareTo`, devolver `compareItems[]` + `compareTotals`.
   - `items-performance.tsx`: nova prop `compare`, indexa `compareItems` por `accountId:externalItemId`, renderiza delta inline (sem "vs X,XX" — não cabe na célula).

2. **Busca por SKU funcional ponta-a-ponta** — hoje o input "Buscar SKU" envia pra `/api/metrics`, que filtra `dailyMetric.findMany({ where: { sku: X } })` mas só temos rows com `sku=null` → cards/chart zeram. Tabela tem o filtro mas vira zero também por consequência visual.
   - Branch novo em `/api/metrics/route.ts`: quando `sku` é fornecido, agregar de `Order/OrderItem` direto:
     - `prisma.order.findMany({ where: { items: { some: { sku } } }, include: { items: { where: { sku } } } })`.
     - Por dia: `grossSales += sum(unitPrice*quantity)` (sem frete — não dá pra splitar entre items), `unitsSold`, `ordersCount`.
     - `visits` por dia: `prisma.dailyItemMetric.findMany({ where: { externalItemId in distinct(items com sku) } })`.
     - Mesma agregação corre pra `compareSeries` quando `compareFrom`/`compareTo` chegam.
   - Path sem SKU continua igual (DailyMetric direto). Branch é local; sem refactor amplo. Sem migration.

3. **SKU abaixo do título na tabela** — usuário precisa cruzar com sistemas internos sem abrir o anúncio.
   - Endpoint `/api/metrics/items`: lookup adicional `prisma.orderItem.findMany({ where: { sku: not null, externalItemId in [...], order: { accountId in scope, paidAt in window } }, distinct: ["externalItemId","sku"] })`. Constrói `Map<accountId:externalItemId, string[]>`. Inclui no row como `skus: string[]`.
   - `items-performance.tsx`: extra linha `text-[10px] text-muted-foreground` com `SKU: {skus.join(", ")}` quando array tem ≥ 1 item. Nada exibido se vazio.

Arquivos: `src/app/api/metrics/items/route.ts`, `src/app/api/metrics/route.ts`, `src/app/(app)/analise/items-performance.tsx`, `src/app/(app)/analise/dashboard.tsx` (passar `compare={compare}` em `<ItemsPerformance/>`).

### Próximos suspects/melhorias (backlog priorizado)

- ~~**Cap de 1000 orders por janela**~~ — resolvido na sessão 2026-05-11 via `fetchOrdersBackfill` com binary subdivide.
- ~~**Cron/job runner**~~ — resolvido na sessão 2026-05-11 via `node-cron` + `instrumentation.ts`.
- **Per-SKU `DailyMetric`**: busca SKU em `/api/metrics` hoje agrega Order/OrderItem on-the-fly (custo O(orders com aquele SKU)). Pra muitos pedidos, persistir rollup per-SKU resolveria.
- **Status counting**: confirmar que ML painel conta paid + cancelled (atual) e não paid + cancelled + payment_required + invalid. Comparar contagem total contra painel quando suspeitar.
- **Bug Turbopack + Prisma**: depois de `prisma migrate dev` é preciso reiniciar `npm run dev`, senão o bundle do Prisma client fica stale e `dailyMetric.createMany` quebra com `Unknown argument 'cancelledSales'`. Mitigação: `npx tsx scripts/force-sync.ts` bypass o dev server.

### Backlog de UX e features (sem prioridade ainda)

- Layout geral (cores, espaçamento, hierarquia visual).
- Date range custom no comparativo (hoje só "período anterior" / "ano anterior" relativos).
- Curva de comparação no chart (cor sutil, opacity ~0.4 ou stroke-dasharray).
- Per-SKU `DailyMetric` (pra busca SKU funcionar com dados reais).
- Window splitting > 1000 orders (V2 de `fetchAllOrders`, hoje há só a flag).
- Editar label da conta (renomear).
- Multi-select no filtro de loja (hoje é "1 loja ou todas").
- Indicador visual da loja selecionada nos cards de métrica.
- Cron/job runner pra sync automático (BullMQ, Inngest).
- Encriptação at-rest dos tokens ML no SQLite.
- Conexões Shopee + Tiny ERP (cards já existem, falta integração).

### Como retomar a sessão

1. `npm run site` — sobe dev (porta 3000) + ngrok (`https://tacky-entity-zombie.ngrok-free.dev`) juntos. Logs prefixados; `Ctrl+C` derruba os dois.
2. Login `demo@ecomerceg.app` / `demo1234` em <https://tacky-entity-zombie.ngrok-free.dev/login>.
3. Conta ML `Bruen` já conectada e com dados — pode ir direto pra `/dashboard/anuncios` (hub: `/dashboard`) ou clicar Sincronizar pra refresh.
4. Debug DB: `npx tsx scripts/inspect-counts.ts`, `inspect-period.ts <fromKey> <toKey>`, `inspect-orders.ts`, `inspect-days.ts`.
5. Sync via CLI (bypass do dev server pra evitar Turbopack stale): `npx tsx scripts/force-sync.ts [accountId] [backfill|incremental]`.

## Architecture

### Stack
Next.js 16 (App Router) · TypeScript · Tailwind v4 · shadcn/ui · Recharts · Prisma 7 + SQLite · Auth.js v5 (`next-auth@beta`).

### Route layout
The App Router uses **two route groups** that share `app/layout.tsx` (HTML shell + Toaster):

- `src/app/(auth)/…` — `/login`, `/signup`. Centered card layout, no sidebar, no session required.
- `src/app/(app)/…` — `/`, `/dashboard` (hub), `/dashboard/anuncios` (análise de vendas), `/dashboard/campanhas` (stub "em breve"), `/integracoes`. The group's `layout.tsx` calls `auth()` and `redirect("/login")` if no session, then renders `<AppSidebar/>` + page content. Wraps children in `<AuthSessionProvider/>` so `signOut()` works in client components.

`middleware.ts` enforces the same auth gate at the edge using `authConfig` from `src/auth.config.ts`. The matcher excludes `api/auth`, static assets, and files with extensions.

### Auth (Auth.js v5)
- `src/auth.config.ts` — **edge-safe** config (no Prisma import). Used by `middleware.ts` and re-spread into the full config. Owns the `authorized`, `jwt`, and `session` callbacks; sets JWT session strategy.
- `src/auth.ts` — full config. Imports Prisma + bcryptjs and adds the `Credentials` provider. Exports `handlers`, `auth`, `signIn`, `signOut`.
- `src/app/api/auth/[...nextauth]/route.ts` — re-exports `handlers.GET` / `handlers.POST`.
- `src/app/api/signup/route.ts` — bcrypt-hashes the password and creates a `User`. The Credentials `authorize` callback compares hashes.
- `src/types/next-auth.d.ts` — module augmentation that adds `id` to `Session.user` and `JWT`.

When adding new server-side checks: import `auth` from `@/auth` (NOT `@/auth.config`).

### Database (Prisma 7 + SQLite)

The Prisma client uses the **new generator** (`provider = "prisma-client"`) and emits TypeScript files into `src/generated/prisma/`. Always import via `@/lib/prisma` (singleton) — don't `new PrismaClient()` elsewhere.

**Driver adapter is mandatory.** The new client does not accept `datasourceUrl` or auto-load the URL — it requires either a driver adapter or `accelerateUrl`. We use `@prisma/adapter-better-sqlite3` (`PrismaBetterSqlite3`, lowercase `s`). `src/lib/prisma.ts` strips the `file:` prefix from `DATABASE_URL` before passing it to the adapter. The seed script (`prisma/seed.ts`) constructs its own client the same way — copy that pattern for any other standalone scripts.

**SQLite does not support `enum`.** Provider and status are stored as strings; the allowed values + labels live in `src/lib/integrations.ts` (`IntegrationProvider`, `IntegrationStatus`, `PROVIDER_LABELS`, `MULTI_ACCOUNT_PROVIDERS`). When adding a new provider, update that file, not the Prisma schema.

Schema overview:
- `User` ↔ `IntegrationAccount` (1:N) — a user can have **multiple accounts per provider** (uniqueness is `(userId, provider, externalAccountId)`). This is intentional — Mercado Livre and Shopee support multi-account; Tiny ERP doesn't (enforced in TS via `MULTI_ACCOUNT_PROVIDERS`).
- `IntegrationAccount` ↔ `Order` ↔ `OrderItem` — raw sync data. `Order.rawJson` keeps the original payload for debugging.
- `IntegrationAccount` ↔ `DailyMetric` — pre-aggregated rows keyed by `(accountId, date, sku)`. `sku = null` means "all SKUs aggregated for that day". Derived metrics (`avgPrice`, `conversion`) are **not** stored — they're computed at query time in `src/lib/metrics.ts` (`pointWithDerived`, `totalsFromSeries`).

The dashboard `/api/metrics` route reads `DailyMetric` and aggregates across all of the user's accounts (or one specific `accountId`). It does **not** touch `Order`/`OrderItem` directly — those are the source of truth, `DailyMetric` is the read model. Whatever sync job we add for Mercado Livre must populate `DailyMetric` after upserting orders.

### Dashboard (`/dashboard` hub + sub-rotas)
`/dashboard/page.tsx` é um hub-card com seções **Criação** (Campanhas, Vendedores) e **Relatório** (Análise de Vendas). Sidebar destaca "Dashboard" via `pathname.startsWith("/dashboard")`.

### Campaigns (`/dashboard/campanhas` + `/dashboard/vendedores`)
Campanha = planejamento comercial pra um produto/família (ex.: "Acabamento C40") com data início/fim, status (`em_aberto`/`em_andamento`/`finalizada`), vendedores (M:N via `CampaignSeller`) e items (SKU + título + preço venda + preço promo + custo). Status manual, datas obrigatórias. Items são **planejados** (não anúncios existentes no ML); ganham `externalItemId` futuramente quando publicação ML for implementada.

- Schema: `Seller`, `Campaign`, `CampaignSeller`, `CampaignItem` (migration `20260511175553_add_campaigns`). Status como string + helpers em `src/lib/campaigns.ts` (`CAMPAIGN_STATUSES`, `CAMPAIGN_STATUS_LABELS`, `computeMargin`).
- API: `/api/sellers`, `/api/sellers/[id]`, `/api/campaigns`, `/api/campaigns/[id]` (PATCH aceita `items` array → replace-all dentro de transação), `/api/campaigns/[id]/items[/itemId]` (per-item).
- Soft-delete em `Seller.active`: vendedor desativado some da lista mas campanhas mantêm referência (UI mostra "(inativo)").
- UI: lista com filtros status/vendedor; form de criação reusa `CampaignForm` (também usado pelo detalhe via `CampaignDetail`). Items table inline editável; "Colar SKUs" abre dialog com textarea pra paste em massa.
- **Filtro em `/dashboard/anuncios`** via dropdown "Campanha" (carregado server-side em `dashboard/anuncios/page.tsx`). `/api/metrics` e `/api/metrics/items` aceitam `campaignId=X`; resolvem pros SKUs distinct de `CampaignItem` e usam o mesmo branch SKU. Interseção com `sku=` quando ambos vêm. Período do dashboard continua independente das datas da campanha (decisão de UX).

### Análise de Anúncios (`/dashboard/anuncios`)
A tela analítica vive em `src/app/(app)/dashboard/anuncios/`:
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
4. Calcular union de items que venderam na janela visível (DB) + items ativos hoje (`fetchActiveItemIds`). Multiget `/items?ids=…&attributes=id,title,thumbnail,permalink,status` (até 20/req) → upsert em `MlItem`. Items sem retorno usam título do `OrderItem` como fallback.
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

**SKU-level `DailyMetric`**: ainda não — search SKU em `/dashboard/anuncios` filtra a tabela de items via OrderItem.sku → distinct externalItemId, mas DailyMetric continua só account-level.

**Visits denominator:** the visits set is the union of (a) items that had at least one order in the window and (b) all currently-active items of the seller (`/users/{user_id}/items/search?status=active`, paginated 100 at a time via `fetchActiveItemIds`). This matches the panel's "Visitas" totals within ±2% (small drift comes from ML's own day-bucket timezone). Concurrency 5 via `p-limit` (`VISITS_CONCURRENCY` em `mercadolivre.ts`).

**Items só com visitas (sem vendas)**: `rebuildMetrics` e `rebuildMetricsPartial` chamam `injectVisitsOnlyItems` após `applyOrdersToBuckets`. Pra cada item com `visits > 0` num dayKey aceito, cria entry em `itemBuckets` com zero em sales/orders/units. Resultado: `DailyItemMetric` ganha rows pra union(items que venderam, items visitados). Tabela "Desempenho dos seus anúncios" tem toggle "Incluir sem vendas" (default OFF) que mostra os anúncios mortos pra auditar conversão zero.

#### Sync trigger

`POST /api/integrations/mercadolivre/sync` body `{ accountId, mode? }`. Sem `mode`, resolve adaptativamente: `incremental` se a conta tem `lastSyncAt`, `backfill` se for a primeira sincronização. Override explícito: `mode: "backfill"` força reprocesso total da janela rolling de 4 meses (lento mas corrige drift). Has an in-memory `Map<accountId, Promise>` lock so duplicate clicks are deduplicated within the same Node process. Returns `{ ordersSynced, uniqueItems, daysAggregated, fromDate, toDate, mode, hitOrdersCap, deduped? }`.

The `<SyncButton/>` on `/integracoes` calls this endpoint, toasts the result, and `router.refresh()` so `lastSyncAt` updates immediately.

#### Cron diário (`src/lib/sync/scheduler.ts` + `src/instrumentation.ts`)

`node-cron` registra `0 6 * * *` (06:00 BRT) no boot do servidor Next via `instrumentation.register`. `runAllSyncs` itera `IntegrationAccount` `CONNECTED MERCADO_LIVRE` **sequencialmente** (evita estouro cross-account de rate limit do app ML) e escolhe `mode` adaptativo via `lastSyncAt`. Erros são logados (`console.error`), loop não interrompe. Flag módulo-level `started` evita duplo registro em hot-reload do dev.

Limitação: se o servidor estiver desligado às 06:00 BRT, perde o slot do dia. Migração pra Vercel Cron / Inngest fica V2 quando subir em prod serverless. Teste: trocar `DAILY_CRON` em `scheduler.ts` pra `"*/2 * * * *"`, rodar `npm run dev` por 5 min, ver 2 execuções no log.

### Environment

```env
DATABASE_URL="file:./dev.db"
AUTH_SECRET="<openssl rand -base64 32>"
AUTH_TRUST_HOST="true"
ML_CLIENT_ID=""
ML_CLIENT_SECRET=""
ML_REDIRECT_URI="http://localhost:3000/api/integrations/mercadolivre/callback"
NEXT_PUBLIC_APP_URL="http://localhost:3000"
```

`prisma.config.ts` does `import "dotenv/config"`, so Prisma CLI commands pick up `.env` without the `--env-file` flag. Auth.js reads `AUTH_SECRET` directly from `process.env`.

## Per-user data scoping (audit checklist)

Every endpoint that touches user data **must** filter by `session.user.id` before querying. The current implementation does — keep it that way when adding new routes.

| Surface | Where it scopes |
|---|---|
| `/integracoes` (page) | `prisma.integrationAccount.findMany({ where: { userId: user.id } })` |
| `/dashboard/anuncios` (page) | `prisma.integrationAccount.findMany({ where: { userId: user.id, status: "CONNECTED" } })` |
| `GET /api/metrics` | `accountFilter: { userId: opts.userId }` (`src/app/api/metrics/route.ts`) |
| `POST /api/integrations/mercadolivre/connect` | creates with `userId: session.user.id` |
| `GET  /api/integrations/mercadolivre/callback` | `findFirst({ where: { userId, oauthState } })` |
| `POST /api/integrations/mercadolivre/sync` | rejects `account.userId !== session.user.id` with 404 |
| `DELETE /api/integrations/accounts/[accountId]` | rejects `account.userId !== session.user.id` with 404 |

Pattern for "not found vs forbidden": always return 404 when ownership doesn't match — don't reveal that the row exists in someone else's account.

## Seed and demo data

`prisma/seed.ts` only creates the demo user (`demo@ecomerceg.app` / `demo1234`). **No fake integration accounts or metrics.** Connecting a real ML account and clicking "Sincronizar" is the only way to populate `Order`/`OrderItem`/`DailyMetric`.

To wipe stale fake data from a pre-existing dev.db (the seed used to create a `Loja Demo ML` with `externalAccountId = "demo-ml-001"`):

```bash
npx tsx scripts/wipe-fake-data.ts
```

That script only deletes accounts where `externalAccountId = "demo-ml-001"` — it never touches a real account (whose externalAccountId is the numeric ML user_id).

## Auto-push policy

Every change to this repo is mirrored to GitHub automatically. Owner: `RenanDuraesCruz/ecomerceg` (private).

- A `Stop` hook in `.claude/settings.json` runs `scripts/auto-push.sh` after each Claude turn. The script no-ops when there are no changes; otherwise it stages everything, commits with `auto: <utc-iso-timestamp>`, and pushes to `origin/main`.
- The user explicitly authorized auto-push, so don't ask before pushing — but DO refuse if you'd be pushing something that contains secrets (`.env*`, `*.pem`, real OAuth tokens, etc.). `.env*` and `*.db` are already gitignored.
- If a push fails (network, auth, conflict), surface the error in the next turn instead of silently retrying.
- For commits with substantive changes you'd like to label clearly, prefer making a manual `git commit -m "<descriptive message>"` *before* the turn ends — the auto-push will then just push it as-is. Don't squash or amend prior commits.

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
