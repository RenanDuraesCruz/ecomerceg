# Plano: Containerização do projeto pra acomodar parceiro como extensão

> **Status**: adiado (2026-05-26). Salvo pra revisitar quando o assunto voltar — provavelmente quando o parceiro confirmar como vai contribuir.

## Contexto

O projeto hoje é um monolito Next.js 16 com SQLite local (`file:./dev.db`), tudo num processo só (UI + APIs + sync ML/Tiny + `node-cron` + webhooks). Não há nenhum arquivo de infra (Dockerfile, compose, CI). Roda em Windows com ngrok pra dev.

**O gatilho desta mudança** é a entrada de um parceiro desenvolvendo um sistema como **extensão** do Bruen, com as seguintes restrições já decididas:

- Parceiro tem **dados próprios** e integração leve com o core Bruen (sem competir por escrita nas mesmas tabelas).
- Parceiro **contribui código no mesmo repo** (monorepo, não imagem opaca).
- Hosting de produção ainda indefinido — a solução tem que ser portátil (qualquer Linux com Docker).
- SQLite vs Postgres: o usuário não conhecia o tradeoff. **Decisão proposta neste plano: migrar pra Postgres** (justificativa abaixo).

**Resultado esperado**: o parceiro consegue clonar o repo, rodar `docker compose up`, ter o próprio app rodando lado a lado com o Bruen — vendo só a área dele e o contrato de integração, sem precisar entender o código do core. O Bruen continua trabalhando do jeito de sempre (`npm run site` continua válido pra desenvolvimento local sem Docker).

## Por que Postgres agora (tradeoff explicado)

SQLite tem 1 limitação fatal pro novo cenário: **um único processo escritor por vez**. Quando você containerizar (e vai querer, mesmo que só no dev compartilhado com o parceiro), aparecem 2+ containers que querem tocar dados — e mesmo que o app do parceiro tenha banco próprio, o Bruen vai querer rodar web + worker de sync em containers separados eventualmente, o que SQLite não suporta com segurança (locks em arquivo via volume Docker dão race condition).

Custo da migração: ~1 dia de trabalho — Prisma muda `provider = "postgresql"`, regenera migrations baseline, script lê `dev.db` atual e popula Postgres novo. **Nenhuma query de aplicação muda** (Prisma abstrai dialeto). O driver adapter `@prisma/adapter-better-sqlite3` sai do `src/lib/prisma.ts` (volta pra config padrão Prisma com `DATABASE_URL`).

Benefício imediato: paridade dev/prod, parceiro com instance própria, backup decente (`pg_dump`), e o backlog do CLAUDE.md já listava migrar workers pra "Vercel Cron / Inngest / BullMQ" — Postgres é pré-requisito de qualquer caminho.

## Estrutura recomendada (monorepo + compose)

```
ecomerceg/
├── apps/
│   ├── web/                    # o Next.js atual (move src/, prisma/, scripts/)
│   └── parceiro/               # app do parceiro (stack à escolha dele)
├── packages/
│   └── shared-contracts/       # tipos TS + Zod schemas dos contratos de integração
├── proxy/
│   └── Caddyfile               # reverse proxy: / → web, /parceiro/* → parceiro
├── docker-compose.yml          # web + parceiro + postgres + proxy
├── docker-compose.dev.yml      # override com bind mount + hot reload
├── apps/web/Dockerfile         # multi-stage: deps → build → runner
├── apps/parceiro/Dockerfile    # parceiro mantém o dele
├── .env.example                # raiz: envs compartilhados (DATABASE_URL_*, JWT secret, etc.)
└── package.json                # workspaces: ["apps/*", "packages/*"]
```

**Pontos críticos**:

- **Workspaces npm** (não Turborepo nem Nx — manter simples): `package.json` raiz só lista workspaces. `npm install` na raiz instala tudo. `npm run dev -w apps/web` = `npm run dev` no app web.
- **Reverse proxy** Caddy (em vez de Nginx — config 5x menor, TLS automático em prod): rota path-based pra evitar lidar com subdomínios em dev. URLs ficam `http://localhost/` (Bruen) e `http://localhost/parceiro/` (parceiro). Em prod, mesma config + TLS automático.
- **Auth.js v5 cross-app**: como ambos rodam atrás do mesmo proxy (mesmo origin pro browser), o cookie de sessão do Bruen é visível pro app do parceiro. O parceiro valida sessão chamando um endpoint interno do Bruen (`/api/auth/session-check` — a criar) ou consumindo o cookie diretamente com a mesma `AUTH_SECRET`. **Decisão**: expor endpoint REST em vez de compartilhar segredo — boundary mais limpo, parceiro só precisa do contrato HTTP.
- **Banco**: 1 container Postgres com **2 bancos** dentro (`bruen` e `parceiro`) — mesmo daemon, schemas isolados, backup simples, parceiro não enxerga dados do core. Cada app aponta pra seu próprio `DATABASE_URL`.
- **Comunicação**: parceiro chama o core via `http://web:3000/api/...` (DNS interno do compose). Core chama parceiro via `http://parceiro:3001/api/...`. Autenticação inter-service: HMAC com `INTERNAL_API_SECRET` partilhado, ou JWT emitido pelo core. **Decisão**: HMAC — mais simples pra esse escopo.
- **ngrok** continua funcionando: aponta pra porta do Caddy (`:80`), URLs públicas continuam servindo o OAuth de ML/Tiny normalmente.

## Fases de execução

### Fase 0 — Migração SQLite → Postgres (1 dia, pré-requisito)

**Arquivos a editar**:
- `prisma/schema.prisma`: `provider = "postgresql"`, remover `provider = "prisma-client"` ou ajustar pra compatibilidade.
- `src/lib/prisma.ts`: remover adapter `PrismaBetterSqlite3` e o strip do `file:` prefix. Voltar pra construção padrão `new PrismaClient({ datasourceUrl: process.env.DATABASE_URL })` (já permitido no client v7 com Postgres nativo).
- `prisma/seed.ts`: mesma simplificação.
- `package.json`: remover `@prisma/adapter-better-sqlite3`.
- `.env.example`: `DATABASE_URL="postgresql://bruen:bruen@localhost:5432/bruen"`.
- `CLAUDE.md`: atualizar a seção "Database (Prisma 7 + SQLite)" pra "Prisma 7 + Postgres".

**Migration baseline**: como hoje há ~37 migrations sequenciais SQLite, **não vale rodá-las contra Postgres** (algumas usam sintaxe SQLite-específica). Estratégia:
1. `rm -rf prisma/migrations/` num branch.
2. `npx prisma migrate dev --name baseline_postgres` gera 1 migration única refletindo o schema atual em Postgres.
3. Commit as 2 things juntas: o branch antigo (`legacy-sqlite`) fica como referência histórica.

**Script de import dos dados de dev** (`scripts/migrate-dev-data.ts`): lê tudo de `dev.db` via better-sqlite3 (que ainda fica em devDependencies pro script funcionar) e popula Postgres via Prisma client. Idempotente, segue ordem de FK. Roda 1 vez na máquina do dev.

**Verificação**: `npm run dev` continua subindo. `npx prisma studio` mostra os dados. Dashboard `/dashboard/analise-geral-de-anuncios` continua renderizando com os mesmos números.

### Fase 1 — Reorganizar como monorepo (meio dia)

**Movimentação**:
- Cria `apps/web/`, move `src/`, `prisma/`, `scripts/`, `public/`, `next.config.ts`, `tsconfig.json`, `eslint.config.mjs`, `postcss.config.mjs`, `components.json`, `prisma.config.ts` pra dentro.
- O `package.json` raiz vira workspaces. O do `apps/web/` carrega as deps do app.
- Atualiza tsconfig paths se necessário (path alias `@/*` continua mapeando `src/*` mas relativo a `apps/web/`).
- `npm run site` continua funcionando — só agora é `npm run site -w apps/web`. Aliases na raiz pra compatibilidade.

**Verificação**: `npm install` na raiz, `npm run dev -w apps/web` sobe igual antes.

### Fase 2 — Dockerfile + compose dev (1 dia)

**`apps/web/Dockerfile`** (multi-stage):
1. `deps`: `node:22-alpine`, copia `package*.json`, `npm ci`.
2. `builder`: copia código, `npx prisma generate`, `npm run build`.
3. `runner`: `node:22-alpine`, copia `.next/standalone` + `.next/static` + `public` + `prisma/`. CMD: `node server.js`. Habilitar Next standalone output em `next.config.ts`.

**`docker-compose.yml`** (services):
- `postgres`: imagem `postgres:17-alpine`, volume nomeado, init script cria 2 databases.
- `web`: build `apps/web`, depende de `postgres`, monta `DATABASE_URL`, expõe `:3000` só internamente.
- `parceiro`: placeholder até parceiro entregar (Dockerfile mínimo com `node:22-alpine` + `echo "aguardando código do parceiro"`).
- `proxy`: imagem `caddy:2-alpine`, monta `proxy/Caddyfile`, expõe `:80` e `:443`.

**`docker-compose.dev.yml`** (override): bind mount `apps/web/src` pra dev, `npm run dev` em vez de `node server.js`, env extra.

**`Caddyfile`**:
```
:80 {
  handle_path /parceiro/* {
    reverse_proxy parceiro:3001
  }
  reverse_proxy web:3000
}
```

**Verificação**: `docker compose -f docker-compose.yml -f docker-compose.dev.yml up` sobe tudo. `http://localhost/` mostra o Bruen. `http://localhost/parceiro/` retorna placeholder. ngrok apontando pra `:80` deixa OAuth ML/Tiny funcionar com URL pública.

### Fase 3 — Contratos e espaço do parceiro (1 dia)

**`packages/shared-contracts/`**:
- `src/auth.ts`: tipo `SessionInfo` (subset do `Session.user` do core) + função `verifyHmac(payload, sig, secret)`.
- `src/events.ts`: Zod schemas dos eventos que o core pode emitir (ex.: "campanha criada", "venda registrada") pro parceiro consumir. Mantém vazio até o primeiro caso de uso real aparecer.

**Endpoint novo no core** (`apps/web/src/app/api/internal/session-check/route.ts`): GET autenticado por HMAC retorna `SessionInfo` da sessão Bruen ativa. É o que o parceiro chama pra saber quem está logado.

**Template `apps/parceiro/`**: README orienta o parceiro a entregar:
- `Dockerfile` que builde e rode em `:3001`.
- `package.json` com `dev` e `start`.
- Qualquer stack (Node/Bun/Deno/Python) — só precisa respeitar o contrato HTTP.

**Documentação** (`apps/parceiro/INTEGRATION.md`): variáveis de ambiente que recebe (`INTERNAL_API_SECRET`, `CORE_API_URL=http://web:3000`, `DATABASE_URL` do banco dele), como verifica sessão, como assinar requests inter-service.

**Verificação**: criar um app parceiro mínimo de teste (Express com 1 endpoint que chama `/api/internal/session-check`), subir junto, ver que ele reconhece o usuário logado no Bruen.

### Fase 4 (opcional, futura) — Worker dedicado

Quando o sync ML/Tiny incomodar (deploys derrubando syncs em andamento, ou volume crescer), mover `src/lib/sync/*` + `src/lib/sync/scheduler.ts` + `src/instrumentation.ts` pra `apps/worker/` (Node simples, sem Next). Comunica com o core via mesma DB Postgres. **Fora do escopo deste plano** — listado só pra deixar o caminho aberto.

## Arquivos críticos a editar

- `prisma/schema.prisma` — mudar provider.
- `src/lib/prisma.ts` — remover adapter.
- `prisma/seed.ts` — remover adapter.
- `package.json` (raiz, novo) — workspaces.
- `apps/web/Dockerfile`, `docker-compose.yml`, `docker-compose.dev.yml`, `proxy/Caddyfile` — novos.
- `apps/web/src/app/api/internal/session-check/route.ts` — novo.
- `packages/shared-contracts/` — novo package.
- `CLAUDE.md` — atualizar seções: Database, Environment, How to resume a session, adicionar seção "Estrutura monorepo + Docker".
- `.env.example` — adicionar `DATABASE_URL`, `INTERNAL_API_SECRET`.

## Verificação end-to-end

1. **Phase 0 (Postgres)**: subir Postgres local, rodar import, abrir `npx prisma studio`, conferir que todas as tabelas têm a mesma contagem que antes. Dashboard Bruen renderiza igual.
2. **Phase 1 (monorepo)**: `npm install` na raiz, `npm run dev -w apps/web`, login `bruen@ecomerceg.app`, navegar pra `/dashboard/analise-geral-de-anuncios`, ver gráficos.
3. **Phase 2 (compose dev)**: `docker compose -f docker-compose.yml -f docker-compose.dev.yml up`, `http://localhost/` mostra Bruen, ngrok apontando pra `:80` faz callback ML funcionar (testar conectar uma conta sandbox).
4. **Phase 3 (contratos)**: subir parceiro de teste (Express), chamar `/api/internal/session-check` autenticado por HMAC, ver `{ userId, accountId, role, permissions }` retornados corretamente.

## Riscos e alertas

- **Cron `node-cron` em container**: continua funcionando enquanto for 1 réplica do `web`. Se escalar pra 2+ réplicas, o cron dispara 2x — daí a importância da Fase 4 (worker separado).
- **OAuth redirect URI**: continua sendo a URL pública via ngrok; só o que muda é o destino dentro do compose. Reconfirme `ML_REDIRECT_URI` e `TINY_REDIRECT_URI` se o path mudar.
- **`scripts/auto-push.sh`**: continua rodando no host (não dentro do container), via hook do Claude Code. Nada muda.
- **Performance dev em Windows**: bind mount do `apps/web` em Docker Desktop pra Windows é notoriamente lento (NTFS → ext4). Recomendação: continuar usando `npm run site` direto no host pra desenvolvimento ativo, e usar Docker só pra subir o ambiente compartilhado com o parceiro / testar build de prod.
