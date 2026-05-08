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

## Architecture

### Stack
Next.js 16 (App Router) · TypeScript · Tailwind v4 · shadcn/ui · Recharts · Prisma 7 + SQLite · Auth.js v5 (`next-auth@beta`).

### Route layout
The App Router uses **two route groups** that share `app/layout.tsx` (HTML shell + Toaster):

- `src/app/(auth)/…` — `/login`, `/signup`. Centered card layout, no sidebar, no session required.
- `src/app/(app)/…` — `/`, `/analise`, `/integracoes`. The group's `layout.tsx` calls `auth()` and `redirect("/login")` if no session, then renders `<AppSidebar/>` + page content. Wraps children in `<AuthSessionProvider/>` so `signOut()` works in client components.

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

### Dashboard (`/analise`)
- `dashboard.tsx` is the client-side state owner: period preset + custom range + compare option + SKU + selected metric keys (max 2). Debounces SKU input by 300ms, then refetches `/api/metrics`.
- Period math (presets, custom range, "previous period"/"year ago" comparisons) lives in `src/lib/period.ts`. The API receives plain `from`/`to`/`compareFrom`/`compareTo` ISO date strings — no business logic in the route.
- Metric definitions (label, unit format, chart color) are centralized in `src/lib/metrics.ts`. Adding a new metric = adding to `METRIC_KEYS`/`METRICS` + extending `DailyMetric`/aggregation if it's a fresh data point.
- Chart: clicking a `MetricCard` toggles its key in `selectedMetrics`. With 2 metrics, the chart uses dual Y axes (left/right). With 0, it shows the empty-state hint.

### Mercado Livre OAuth (PKCE)
- `src/lib/mercadolivre.ts` — `generatePkcePair()` (verifier + S256 challenge), `generateState()`, `buildAuthorizeUrl()`, `exchangeCodeForToken()`, `refreshAccessToken()`. All env reads go through `requireEnv` so missing config fails loudly with a Portuguese error.
- `POST /api/integrations/mercadolivre/connect` (`src/app/api/integrations/mercadolivre/connect/route.ts`): pre-creates an `IntegrationAccount` row with status `AWAITING_CONFIG`, stores `oauthState` + `oauthCodeVerifier`, and uses a **placeholder `externalAccountId = "pending:<state>"`** so the row doesn't collide with the `(userId, provider, externalAccountId)` unique index when the same user has other ML accounts. Returns `{ authorizeUrl }`.
- `GET /api/integrations/mercadolivre/callback` (same folder): looks up the account by `oauthState`, exchanges `code + verifier` for tokens, then either updates the row (replacing the placeholder with the real `user_id`) or — if the user had previously connected the same ML account — merges into the existing row and deletes the placeholder. On failure the row is set to `ERROR` with `lastSyncError`. Always redirects back to `/integracoes`.
- ML access tokens expire in 6h. Use `refreshAccessToken()` from the (yet-to-be-built) sync job whenever `tokenExpiresAt` is past.
- The redirect URI in `.env` (`ML_REDIRECT_URI`) **must** match exactly what's registered in the ML developer panel; ML rejects any mismatch.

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
