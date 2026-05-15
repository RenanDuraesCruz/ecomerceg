# EcomerceG+

Dashboard multi-account para e-commerce focado em Mercado Livre. Sincroniza vendas e visitas, mostra métricas e desempenho por anúncio, planeja campanhas com vendedores e custos.

> Versão atual: **[v0.2.0](https://github.com/RenanDuraesCruz/ecomerceg/releases/tag/v0.2.0)**

## Stack

Next.js 16 · React 19.2 · TypeScript · Tailwind v4 · shadcn/ui · Prisma 7 + SQLite · Auth.js v5

## Setup

```bash
npm install
npx prisma migrate dev    # cria dev.db
npx prisma db seed        # cria usuário bruen@ecomerceg.app / demo1234
```

`.env`:

```env
DATABASE_URL="file:./dev.db"
AUTH_SECRET="<openssl rand -base64 32>"
AUTH_TRUST_HOST="true"
ML_CLIENT_ID=""
ML_CLIENT_SECRET=""
ML_REDIRECT_URI="https://<seu-dominio>.ngrok-free.dev/api/integrations/mercadolivre/callback"
NEXT_PUBLIC_APP_URL="https://<seu-dominio>.ngrok-free.dev"
```

ML exige HTTPS — use ngrok com domínio reservado.

## Comandos

```bash
npm run site       # dev + ngrok juntos (usar este pra trabalhar)
npm run dev        # só dev server em :3000
npm run build      # produção
npm run start      # serve build de produção
```

## Como usar

1. `npm run site`
2. Login em `/login` com `bruen@ecomerceg.app` / `demo1234`
3. `/integracoes` → conectar Mercado Livre (OAuth)
4. `/dashboard/anuncios` → clicar "Sincronizar" (primeira vez faz backfill de 4 meses, depois roda incremental)
5. `/dashboard/campanhas` → criar campanhas e atribuir vendedores

Cron diário às 06:00 BRT sincroniza tudo automaticamente.

## Mais

Detalhes de arquitetura, decisões e gotchas em [`CLAUDE.md`](./CLAUDE.md).
