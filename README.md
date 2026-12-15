# Basha Donuts Manager

Bakery point-of-sale and management app. Next.js (App Router, TypeScript, Tailwind CSS) connected to a real Supabase backend (schema, RLS, business RPCs and seed data already deployed).

## Environment variables

Copy `.env.local.example` to `.env.local` and fill in:

```
NEXT_PUBLIC_SUPABASE_URL=https://xgwysrsabskzinsjytdw.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=<the project anon/publishable key>
```

Both are safe for client-side use (the anon key is public by design; all authorization happens through Postgres RLS and the `whoami()`/business RPCs).

## Running locally

```bash
npm install
npm run dev
```

Open http://localhost:3000 — it redirects to `/login`.

- **Owner/manager**: sign in with email + password (`owner@bashadonuts.com` / the project owner password) on the "Email & password" tab.
- **Cashier/baker**: sign in with a 4–6 digit PIN on a shared tablet, on the "PIN" tab. PIN login calls the `pin-login` Supabase Edge Function and keeps the resulting token in `sessionStorage` for the tab's lifetime (12h).

## What's implemented

- Bilingual (Arabic/English) UI with RTL support and a persisted language toggle (`lib/i18n.tsx`).
- Auth layer (`lib/auth.tsx`) exposing `whoami()` (role, permissions, open shift) and the correctly-authenticated Supabase client for either session type.
- Role-based sidebar navigation built from `whoami().permissions` (`lib/nav.ts`, `app/(app)/layout.tsx`).
- Dashboard (`/dashboard`) — real KPIs and breakdowns from `dashboard_today()`.
- POS (`/pos`) — real catalog from `v_pos_catalog`/`v_pos_flavors`, cart, and `create_sale()`. Prompts to open a shift first if none is open.
- Shift close (`/shift`) — 4-step counted-cash flow backed by `shift_summary()` and `close_shift()`.
- Inventory, Recipes, Products, Stocktake, Employees, Expenses, Reports, Settings — permission-gated placeholder pages ("Coming soon"), wired into routing/navigation for the next phase.

## Project structure

- `lib/supabaseClient.ts` — Supabase client factories (GoTrue client for email/password, PIN client, `pinLogin()`).
- `lib/api.ts` — typed RPC/view wrapper (`api(db)`), money helpers (`toAgorot`/`formatShekel`).
- `lib/auth.tsx` — `AuthProvider`/`useAuth()`.
- `lib/i18n.tsx` — `LanguageProvider`/`useLang()` and the translation dictionary.
- `lib/nav.ts` — permission-gated nav item list.
- `components/RequirePermission.tsx` — per-page permission guard + redirect.
- `components/ComingSoon.tsx` — placeholder screen.

## Deploy on Vercel

Set the two `NEXT_PUBLIC_SUPABASE_*` environment variables on the Vercel project, then deploy as usual.
