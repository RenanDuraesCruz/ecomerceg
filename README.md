# EcomerceG+

Dashboard multi-tenant pra e-commerce focado em Mercado Livre e Tiny ERP.
Sincroniza vendas e visitas do ML, espelha o catálogo do Tiny, planeja
campanhas com vendedores/custos e publica anúncios direto no ML.

> Versão atual: **[v0.1.7 — Inclusão de Perfis Secundários](https://github.com/RenanDuraesCruz/ecomerceg/releases/tag/v0.1.7)**

## Stack

Next.js 16 · React 19.2 · TypeScript · Tailwind v4 · shadcn/ui (base-ui) ·
Prisma 7 + SQLite · Auth.js v5 · node-cron

Detalhes técnicos (decisões, gotchas, padrões) ficam em [`CLAUDE.md`](./CLAUDE.md).

## Conceitos

- **Account** — container organizacional. Toda data (campanhas, projetos,
  integrações ML/Tiny, vendedores) pertence a uma Account.
- **User** — pessoa logada. Tem `role`:
  - **OWNER** — dono da conta. Configura, convida, tem todas as permissões.
  - **MEMBER** — funcionário convidado. Só faz o que o OWNER liberou
    nas 17 permissões granulares (ver campanhas, criar campanha,
    publicar anúncio ML, conectar integração, etc.).
- **Projeto** (Produtos Novos) — planejamento de SKUs antes de virarem
  campanha. Tem status (em aberto / em andamento / finalizada),
  sub-projetos, e ao "spawnar" gera uma `Campaign`.
- **Campanha de Anúncios** — plano comercial pra um conjunto de SKUs:
  vendedores responsáveis, período, status, custos. Cada item da
  campanha pode ter dados de anúncio (`CampaignItemAd`) que vão pro
  ML quando publicado.
- **Integration Account** — conexão OAuth com ML (multi-conta) ou
  Tiny ERP (single-account). Sincroniza pedidos, métricas e produtos.

## Setup (dev local)

```bash
npm install
npx prisma migrate dev    # cria dev.db
npx prisma db seed        # cria OWNER bruen@ecomerceg.app / demo1234
```

`.env` (mínimo):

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

ML e Tiny exigem HTTPS pra callback OAuth — em dev, ngrok com domínio
reservado resolve. Em produção, o domínio real.

## Comandos

```bash
npm run site       # dev + ngrok juntos (recomendado pra trabalhar)
npm run dev        # só dev server em :3000
npm run build      # build de produção
npm run start      # serve o build
npm run lint       # ESLint (next lint foi removido em Next 16)
```

## Fluxo de uso

1. **Subir o dev** — `npm run site`. Login em `/login` (OWNER do seed:
   `bruen@ecomerceg.app` / `demo1234`).
2. **Onboarding da Account** — primeiro login do OWNER, preencher
   `/configuracoes/conta` (CNPJ, endereço, responsável). Sem isso o
   sistema fica bloqueado pra MEMBERs (banner "Conta ainda não liberada").
3. **Convidar funcionários** (opcional) — `/configuracoes/equipe` →
   "Convidar funcionário" → marcar permissões + linkar Seller se for
   restrito → copiar o link `/convite/[token]` e mandar por WhatsApp.
   O funcionário aceita, define senha, vira MEMBER.
4. **Conectar integrações** — `/integracoes`:
   - **Mercado Livre** (multi-conta): OAuth PKCE, redirect via ngrok.
     Depois de conectar, "Sincronizar" puxa pedidos dos últimos 4 meses.
   - **Tiny ERP** (single-account): OAuth Keycloak. Backfill automático
     do catálogo de produtos no connect; cron de 15 min mantém em dia.
5. **Cadastrar vendedores** — `/gestao/comercial/vendedores`. Vincule a
   contas ML em `/integracoes` (dropdown "Responsável" por card).
6. **Planejar SKUs novos** — `/gestao/comercial/projeto/produtos-novos`:
   criar projeto, "Adicionar SKU" abre busca instantânea no catálogo
   Tiny (nome ou SKU).
7. **Spawnar campanha** — dentro do projeto, "Criar campanha":
   seleciona SKUs, define período + vendedores + preços, e gera uma
   `Campaign` vinculada ao projeto.
8. **Editar anúncios** — no detalhe da campanha, clicar no lápis de um
   item abre o dialog com todos os campos do anúncio (título, descrição,
   categoria, atributos, fotos, frete, garantia).
9. **Publicar no ML** — "Publicar" no dialog manda pra uma ou várias
   contas ML conectadas. Estoque vem do Tiny (com fallback pra
   `availableQuantity` da campanha).
10. **Analisar** — `/dashboard`:
    - **Análise Geral de Anúncios**: vendas brutas, conversão, comparativo
      de período, filtros por loja/vendedor/campanha/SKU.
    - **Análise de Campanhas**: real × planejado por campanha.

Cron diário 06:00 BRT (sync ML) + cron 15min (sync Tiny produtos) rodam
automaticamente quando o servidor Next está no ar.

## Highlights v0.1.7 — Inclusão de Perfis Secundários

- **Perfis secundários (MEMBER)**: convite via link manual sem email
  (`/convite/[token]`). OWNER controla 17 permissões granulares.
- **UI gating completo**: botões de criar/editar/excluir/publicar somem
  da tela quando o usuário não tem a permissão correspondente — em
  vendedores, integrações, projetos e campanhas.
- **Onboarding obrigatório de Account**: PJ, endereço e responsável
  precisam estar preenchidos antes do sistema liberar pra MEMBERs.
- **Escopo "restrito ao próprio vendedor"**: MEMBER linkado a um Seller
  só vê campanhas/vendas desse vendedor.
- **Bug fixes**: signout cross-origin (ngrok), banner do onboarding com
  contador inteligente, scroll do dialog de editar anúncio.

[Histórico completo de releases →](https://github.com/RenanDuraesCruz/ecomerceg/releases)
