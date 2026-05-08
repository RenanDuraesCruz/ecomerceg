# EcomerceG+

Dashboard multi-account para e-commerce focado em Mercado Livre. Conecta uma ou mais contas via OAuth, sincroniza vendas e visitas, e mostra cards, série temporal e desempenho detalhado por anúncio em `/analise`.

> Versão atual: **[v0.1.0](https://github.com/RenanDuraesCruz/ecomerceg/releases/tag/v0.1.0)** — primeira release funcional.

## O que faz

- **Conexão OAuth (PKCE)** com Mercado Livre, com refresh automático de token e retry em 401/429.
- **Sync** de pedidos, items e visitas — popula um read model otimizado (`DailyMetric` + `DailyItemMetric`) que serve o dashboard sem chamadas ML por request.
- **Multi-account** — cada usuário pode conectar múltiplas contas ML, com isolamento por sessão em todos os endpoints.
- **Dashboard `/analise`** — cards (Vendas Brutas, Pedidos, Unidades, Preço Médio, Visitas, Conversão, Canceladas, Valor Cancelado) com delta vs período de comparação; linha do tempo com até 2 métricas sobrepostas; tabela "Desempenho dos seus anúncios" com imagem, plataforma, conta, link, métricas per-item.
- **Filtros**: período (ontem / 7d / 15d / 30d / personalizado + comparativo), conta, busca por SKU.
- **Timezone fixo** em `America/Sao_Paulo` — buckets diários consistentes em qualquer servidor.
- **Retenção rolling de 180 dias** — sync poda dados antigos automaticamente.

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
npm run dev
```

`/integracoes` para conectar conta, depois `/analise` e clique "Sincronizar" para popular as métricas.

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
- `src/app/(app)/` — `/`, `/analise`, `/integracoes` (gated por sessão via layout).
- `src/lib/sync/mercadolivre.ts` — pipeline completo de sync (orders → items metadata → visits → rebuild).
- `src/lib/tz.ts` — single source of truth para conversões data ↔ string em APP_TZ.
- `src/lib/ml-fetch.ts` — wrapper de fetch com refresh de token + retry.
- `src/components/ui/` — shadcn (registry novo do `@base-ui/react`; `asChild` virou `render={...}`).

Detalhes adicionais (decisões, gotchas, pipeline interno, convenções) estão em [`CLAUDE.md`](./CLAUDE.md).

## Roadmap

- Delta vs comparativo nas linhas da tabela de anúncios.
- Busca por SKU funcional ponta-a-ponta (hoje só filtra a tabela).
- SKU exibido abaixo do título de cada anúncio.
- Window splitting para janelas com mais de 1000 vendas no ML.
- Conexões Shopee e Tiny ERP (cards já existem em `/integracoes`).
- Cron/job runner para sync automático (BullMQ ou Inngest).
- Encriptação at-rest dos tokens ML no SQLite.
