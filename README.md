# EcomerceG+

Análise de anúncios para Mercado Livre, Shopee e Tiny ERP — múltiplas contas por marketplace, dashboard com métricas (vendas, unidades, conversão, visitas) e comparativo de período.

## Stack

Next.js 16 (App Router) · TypeScript · Tailwind v4 · shadcn/ui (base-ui) · Recharts · Prisma 7 + SQLite · Auth.js v5.

## Setup

```bash
npm install
cp .env.example .env       # preencha AUTH_SECRET (use: node -e "console.log(require('crypto').randomBytes(32).toString('base64'))")
npx prisma migrate dev     # cria dev.db e aplica o schema
npx prisma db seed         # popula usuário demo + 90 dias de métricas mock
npm run dev                # http://localhost:3000
```

Login demo: **`demo@ecomerceg.app` / `demo1234`**.

Você também pode criar uma nova conta em `/signup`.

## Conectar Mercado Livre (OAuth PKCE)

1. Acesse <https://developers.mercadolivre.com.br/devcenter> e crie um app.
2. Em "Redirect URI", cadastre **exatamente**:
   ```
   http://localhost:3000/api/integrations/mercadolivre/callback
   ```
   (em produção, use o domínio público — a URL precisa bater com `ML_REDIRECT_URI` no `.env`).
3. Copie `Client ID` e `Client Secret` para `.env`:
   ```env
   ML_CLIENT_ID="..."
   ML_CLIENT_SECRET="..."
   ML_REDIRECT_URI="http://localhost:3000/api/integrations/mercadolivre/callback"
   ```
4. No app, vá em **Integrações → Conectar conta Mercado Livre**, dê um rótulo, autorize. Repita para conectar várias contas ML.

## Scripts úteis

| Comando | O que faz |
|---|---|
| `npm run dev` | Dev server (Turbopack) em <http://localhost:3000> |
| `npm run build` | Build de produção |
| `npm run start` | Sobe o build de produção |
| `npx prisma studio` | GUI para inspecionar o `dev.db` |
| `npx prisma migrate reset` | **Apaga** o banco e reaplica schema + seed |

## Próximos passos (fase 2)

- Sync job que puxa `/orders/search` da API do ML, popula `Order`/`OrderItem` e agrega em `DailyMetric`.
- Endpoint `/items/{id}/visits/time_window` para preencher visitas reais (hoje só agregamos vendas).
- Conexão Shopee (Open Platform) e Tiny ERP (API v3 + token).
- Cron / job runner (BullMQ ou similar) para rodar o sync incremental.

Veja `CLAUDE.md` para detalhes de arquitetura e convenções.
