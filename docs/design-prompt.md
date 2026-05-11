# Prompt pra Claude Design — redesign do EcomerceG+

Cola o bloco abaixo numa sessão Claude (web ou outra IA de design) quando tiver limite disponível.

---

Você é designer de produto. Quero redesignar visualmente o EcomerceG+, um dashboard
multi-account de e-commerce focado em Mercado Livre. Sincroniza vendas e visitas
da API ML e mostra cards, gráficos e tabelas pro vendedor entender desempenho dos
anúncios e gerenciar campanhas comerciais.

## Restrição de marca (única)

- Cor primária: **azul escuro** (você escolhe o tom exato).
- Cor secundária / de destaque: **laranja vivo** (você escolhe o tom exato).
- Light mode + dark mode, os dois.

Todo o resto — tipografia, espaçamento, sombras, raio dos cantos, microinterações,
ilustrações, vazios, tom de voz visual — é decisão sua.

## Stack técnica (não muda)

- Next.js 16 (App Router) + React 19.2
- Tailwind v4 com CSS-first config (variáveis CSS em `globals.css`, sem
  `tailwind.config.ts`)
- shadcn/ui no registry novo (`@base-ui/react` — `asChild` foi substituído por
  `render={<Element/>}`)
- Recharts para gráficos
- Todo texto da UI é em **português (pt-BR)**

A entrega precisa ser implementável como tokens CSS + classes Tailwind + variantes
de componentes shadcn. Sem imagens estáticas finais.

## Telas a redesignar

### Auth (sem sidebar, layout central)
- `/login`, `/signup` — card central com form (email, senha), link pra alternar.

### App (com sidebar à esquerda + topbar)
- `/` — Home. Saudação + 2 cards-botões grandes (Integrações, Dashboard).
- `/integracoes` — Cards por marketplace (Mercado Livre conectado, Shopee/Tiny
  vindo). Cada card mostra nome, status, último sync, botões "Sincronizar" e
  "Desconectar". Toasts de sucesso/erro via sonner.
- `/dashboard` — Hub central com 2 seções: **Criação** (cards "Campanhas" e
  "Vendedores") e **Relatório** (card "Análise de Vendas").
- `/dashboard/anuncios` — Tela principal de análise. Tem:
  - Card de filtros (PeriodPicker, dropdown de conta, dropdown de campanha,
    busca por SKU).
  - Grid de 8 MetricCards (Vendas Brutas, Pedidos, Unidades, Preço Médio,
    Visitas, Conversão, Canceladas, Valor Cancelado). Cada card mostra valor
    grande, delta vs período de comparação (seta + % colorido), e fica
    selecionável (até 2) pra alimentar o chart.
  - Linha do tempo (Recharts) com até 2 métricas sobrepostas (dual Y axis).
  - Tabela "Desempenho dos seus anúncios" com imagem, plataforma, conta,
    título-link, e métricas per-item. Toggle "Incluir sem vendas".
- `/dashboard/campanhas` — Lista de campanhas. Filtros por status (chips
  selecionáveis: Em aberto / Em andamento / Finalizada) e por vendedor.
  Tabela com nome, família, status badge, período, chips de vendedores,
  contagem de items. Botão "Nova campanha".
- `/dashboard/campanhas/nova` e `/dashboard/campanhas/[id]` — Form. Bloco de
  informações (nome, família, período, status, vendedores multi-select com
  chips, notas) + bloco "Anúncios planejados" como tabela inline editável
  (SKU, título, preço de venda, preço promocional, custo, margem
  computada). Botão "Adicionar item", botão "Colar SKUs" (dialog com
  textarea). No edit mode tem também "Excluir campanha".
- `/dashboard/vendedores` — Tabela simples (nome + nº de campanhas + ações).
  Dialogs pra criar/renomear/desativar.

### Componentes globais
- **AppSidebar** (`src/components/app-sidebar.tsx`): vertical, colapsável
  (16ch ↔ 64ch). Itens atuais: Home, Dashboard, Integrações. Ícones lucide.
  Logo + nome no topo. Botão "Ocultar" no rodapé.
- **AppTopbar** (`src/components/app-topbar.tsx`): sticky, h-16. Mostra título
  + subtítulo da página à esquerda; UserMenu (avatar + dropdown com signOut)
  à direita.
- **MetricCard**: card clicável com label pequeno, valor grande em
  tabular-nums, hint pequeno, ponto colorido no canto (cor da métrica),
  delta inline com seta. Estado "selecionado" tem ring de 2px na cor da
  métrica.
- **DeltaBadge**: seta (up/down/flat) + % colorido (verde/vermelho/cinza).
  Usado nos cards e inline nas células da tabela.
- **PeriodPicker**: dropdown com presets (Ontem / 7d / 15d / 30d /
  Personalizado) + sub-dropdown de comparação (Sem comparação / Período
  anterior / Ano anterior). No "Personalizado" abre Calendar com range.
- **Tabela shadcn** (`src/components/ui/table.tsx`): usada em vários lugares
  com a mesma estética. Rows clicáveis em algumas telas.
- **Dialog** (`src/components/ui/dialog.tsx`): pra forms curtos (criar
  vendedor, colar SKUs, confirmar exclusão).
- **Toast** via sonner.

## O que precisa nascer do design

1. **Tokens de cor** em formato CSS variables (HSL ou OKLCH), light + dark, com
   pelo menos: background, foreground, primary (azul), accent (laranja), muted,
   border, destructive, success, warning, ring. Os 8 cores das métricas
   (grossSales, unitsSold, ordersCount, avgPrice, visits, conversion,
   cancelledOrdersCount, cancelledSales) também precisam de palette
   coordenada com a primária.
2. **Tipografia** — pelo menos 2 fontes (heading + body) ou 1 pra tudo. Escala
   de tamanho (xs → 4xl), pesos, line-height. Sugere se faz sentido usar
   sistema (-apple-system) ou puxar Google Fonts.
3. **Espaçamento/raio/sombras** — tokens. Tailwind v4 já dá uma base; ajusta
   se quiser sair do default.
4. **Variantes dos componentes-chave**:
   - Button: primary, secondary, outline, ghost, destructive, link.
   - Card: variação base + variação "clickable/hover".
   - Badge: pelo menos 4 cores (status campanha + neutro).
   - MetricCard: estado normal vs selecionado.
5. **Mockups (em ASCII, descrição textual ou Tailwind/HTML)** das telas
   principais:
   - `/login`
   - `/` (home)
   - `/dashboard` (hub)
   - `/dashboard/anuncios` (a mais densa — chart + cards + tabela)
   - `/dashboard/campanhas/nova` (form com items inline)
   - `/integracoes` (cards de marketplace)
6. **Padrão de microinterações** — hover/focus/active dos botões, transição
   do sidebar, loading states (skeleton), empty states com tom amigável.

## Considerações práticas

- Densidade da tabela "Desempenho dos seus anúncios" é alta — 11 colunas com
  delta inline em 6 delas. Pensa em hierarquia tipográfica e cor pra não
  virar mar de números.
- O cron diário às 06:00 BRT roda sozinho — o usuário **não** acompanha sync
  ao vivo. Mas tem um botão "Sincronizar" manual em `/integracoes` que mostra
  toast. Pensa em "estado calmo" como default.
- Multi-account: a UI precisa transmitir bem qual conta está sendo vista
  (filtro "Todas" / "Loja X"). Hoje é só um dropdown.
- App é em pt-BR — copywriting visual também.

Manda primeiro os tokens (paleta light + dark + escala tipográfica) pra eu
aprovar, depois os mockups por tela. Sem desenhar tudo de uma vez.
