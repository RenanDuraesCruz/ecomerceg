# EcomerceG+

Dashboard multi-account para e-commerce focado em Mercado Livre. Conecta uma ou mais contas via OAuth, sincroniza vendas e visitas, e mostra cards, série temporal e desempenho detalhado por anúncio em `/dashboard/anuncios`. Planeje campanhas (`/dashboard/campanhas`) e atribua-as como filtro na análise.

> Versão atual: **[v0.2.0](https://github.com/RenanDuraesCruz/ecomerceg/releases/tag/v0.2.0)** — sync incremental, dashboard hub, campanhas CRUD.

## O que faz

- **Conexão OAuth (PKCE)** com Mercado Livre, com refresh automático de token e retry em 401/429.
- **Sync incremental** baseado em `order.date_last_updated.from` (delta diário ~10s) com fallback adaptativo pra **backfill** com binary subdivide quando ultrapassa o cap de 1000 orders por janela ML.
- **Cron diário** (`0 6 * * *` BRT) via `node-cron` + `instrumentation.ts` — sincroniza todas as contas conectadas sozinho.
- **Read model otimizado** (`DailyMetric` + `DailyItemMetric`) que serve o dashboard sem chamadas ML por request.
- **Multi-account** com isolamento por sessão em todos os endpoints.
- **Dashboard `/dashboard/anuncios`** — cards com delta vs comparativo; linha do tempo com até 2 métricas sobrepostas; tabela "Desempenho dos seus anúncios" com toggle pra ver anúncios visitados sem vendas.
- **Filtros**: período (ontem / 7d / 15d / 30d / personalizado + comparativo), conta, busca por SKU, campanha.
- **Campanhas + Vendedores** (`/dashboard/campanhas`, `/dashboard/vendedores`) — planeje produtos (SKU + título + preço + custo + margem), atribua vendedores, filtre na análise.
- **Timezone fixo** em `America/Sao_Paulo` e retenção rolling de 180 dias.

## Stack

Next.js 16 (App Router, Turbopack) · React 19.2 · TypeScript · Tailwind v4 (CSS-first) · shadcn/ui (`@base-ui/react`) · Recharts · Prisma 7 + SQLite · Auth.js v5 (`next-auth@beta`).

## Setup

### 1. Dependências e banco

```bash
npm install
npx prisma migrate dev          # cria dev.db e aplica migrations
npx prisma db seed              # cria usuário demo (demo@ecomerceg.app / demo1234)
```

Login demo: **`demo@ecomerceg.app` / `demo1234`**. Ou crie uma conta nova em `/signup`.

### 2. `.env`

```env
DATABASE_URL="file:./dev.db"
AUTH_SECRET="<openssl rand -base64 32>"
AUTH_TRUST_HOST="true"
ML_CLIENT_ID=""
ML_CLIENT_SECRET=""
ML_REDIRECT_URI="http://localhost:3000/api/integrations/mercadolivre/callback"
NEXT_PUBLIC_APP_URL="http://localhost:3000"
```

### 3. Conectar Mercado Livre (OAuth PKCE)

ML recusa `http://localhost` em produção e exige HTTPS. Para dev:

1. Em <https://developers.mercadolivre.com.br/devcenter> crie um app.
2. Cadastre o **redirect URI** exatamente igual ao do `.env` (em dev você pode usar `http://localhost:3000/api/integrations/mercadolivre/callback`; quando publicar, troque para o domínio HTTPS).
3. Copie `Client ID` e `Client Secret` para o `.env`.
4. No app, **Integrações → Conectar Mercado Livre**, dê um rótulo, autorize. Repita para múltiplas contas.

Para usar HTTPS em dev (algumas contas ML rejeitam localhost mesmo no callback), suba um tunnel ngrok com domínio reservado e ajuste `ML_REDIRECT_URI` + `NEXT_PUBLIC_APP_URL`:

```bash
ngrok http --url=<seu-dominio>.ngrok-free.dev 3000
```

### 4. Dev server

```bash
npm run dev        # só dev (3000)
npm run site       # dev + ngrok bundled (recomendado pra ML OAuth)
```

`/integracoes` para conectar conta, depois `/dashboard/anuncios` e clique "Sincronizar" para popular as métricas (primeira vez faz backfill de 4 meses; depois roda incremental).

## Comandos úteis

```bash
npm run dev                                # dev server (Turbopack) em :3000
npm run build && npm run start             # produção
npx prisma migrate dev --name <nome>       # nova migration
npx prisma migrate reset                   # nuke local DB e re-aplica + seed
npx prisma generate                        # regenera o client em src/generated/prisma
npx prisma studio                          # GUI pra inspecionar dev.db

# Scripts de debug (em scripts/)
npx tsx scripts/inspect-counts.ts                    # contagens de todas as tabelas
npx tsx scripts/inspect-period.ts <from> <to>        # totais do dashboard num range
npx tsx scripts/inspect-items-period.ts <from> <to>  # ranking per-item
npx tsx scripts/force-sync.ts                        # sync via CLI (bypass do dev server)
```

## Estrutura

- `src/app/(auth)/` — `/login`, `/signup` (sem sidebar, sem sessão).
- `src/app/(app)/` — `/`, `/dashboard` (hub), `/dashboard/anuncios`, `/dashboard/campanhas`, `/dashboard/vendedores`, `/integracoes` (gated por sessão via layout).
- `src/lib/sync/mercadolivre.ts` — pipeline completo de sync (orders → items metadata → visits → rebuild, com binary subdivide e incremental delta).
- `src/lib/sync/scheduler.ts` + `src/instrumentation.ts` — cron diário registrado no boot.
- `src/lib/tz.ts` — single source of truth para conversões data ↔ string em APP_TZ.
- `src/lib/ml-fetch.ts` — wrapper de fetch com refresh de token + retry.
- `src/components/ui/` — shadcn (registry novo do `@base-ui/react`; `asChild` virou `render={...}`).

Detalhes adicionais (decisões, gotchas, pipeline interno, convenções) estão em [`CLAUDE.md`](./CLAUDE.md).

## Roadmap

- Per-SKU `DailyMetric` rollup persistido (hoje agrega on-the-fly).
- Vercel Cron / Inngest pra rodar fora de máquina local.
- Encriptação at-rest dos tokens ML no SQLite.
- Conexões Shopee e Tiny ERP (cards já existem em `/integracoes`).
- Métricas agregadas de campanha (planejado vs realizado, KPI próprio).
- Publicação de anúncios direto do sistema (criar MLB a partir de `CampaignItem`).
