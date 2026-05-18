# EcomerceG+

Dashboard multi-account para e-commerce focado em Mercado Livre, com integração Tiny ERP para base de produtos. Sincroniza vendas e visitas, mostra métricas e desempenho por anúncio, planeja campanhas com vendedores e custos.

> Versão atual: **[v4.0](https://github.com/RenanDuraesCruz/ecomerceg/releases/tag/v4.0)**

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
TINY_CLIENT_ID=""
TINY_CLIENT_SECRET=""
TINY_REDIRECT_URI="https://<seu-dominio>.ngrok-free.dev/api/integrations/tiny/callback"
NEXT_PUBLIC_APP_URL="https://<seu-dominio>.ngrok-free.dev"
```

ML e Tiny exigem HTTPS — use ngrok com domínio reservado.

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
3. `/integracoes` → conectar Mercado Livre e Tiny ERP (OAuth)
4. Tiny dispara backfill automático no connect; cron de 15 min mantém o espelho local atualizado
5. Em qualquer projeto Produtos Novos → "Adicionar SKU" → busca o catálogo Tiny ao vivo (nome ou SKU)
6. `/dashboard/analise-geral-de-anuncios` → clicar "Sincronizar" nas contas ML (backfill 4 meses → incremental)
7. `/gestao/comercial` → criar campanhas a partir de projetos com vendedores

Cron diário 06:00 BRT (ML) + cron 15min (Tiny produtos) rodam automaticamente.

## Highlights v4.0

- **Tiny ERP integrado** (OAuth v3): espelho local de produtos com sync a cada 15 min, busca instantânea no dialog "Adicionar SKU"
- **Hierarquia Project ↔ Campaign rigorosa**: campanha só nasce de projeto, vínculo visível em chips na listagem e timeline de status
- **Subprojetos com renumeração inteligente**: ao esvaziar um pai via pull, o sub mais antigo herda o nome e os demais renumeram preservando custom names
- **`/integracoes` em linhas**: layout vertical accordion-style, conta única por linha; ERPs separados de marketplaces nos filtros de loja

## Mais

Detalhes de arquitetura, decisões e gotchas em [`CLAUDE.md`](./CLAUDE.md).
