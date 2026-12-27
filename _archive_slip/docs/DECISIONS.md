# DECISIONS.md — Reconciled Build Decisions

Key decisions resolved during the Phase 0 repository audit before writing application code.

| # | Topic | Decision | Reason |
|---|---|---|---|
| 1 | **Authentication Provider** | **Firebase Auth** + **Supabase DB** (Third-Party Auth) | Explicitly requested by the user earlier and already implemented & locally verified across all 6 migrations (`text` UIDs, `((select auth.jwt()) ->> 'sub')`) and Edge Functions (`_shared/firebase.ts`). |
| 2 | **Admin Route Path** | **`/dheerajcarpentercreatedadmin`** (never `/admin`) | Confirmed across the repository's `TECH_STACK.md`, `SYSTEM_ARCHITECTURE.md`, and `ARCHITECTURE_DECISIONS.md` (explicitly chosen by the user earlier). The tentative `/dheeraj-carpenter-pages-admin` note was specified only as a fallback when no route exists in the repo. |
| 3 | **Web Framework** | **React 19 + TypeScript + Vite 8 + React Router + Tailwind CSS v4 + TanStack Query + Motion 15 + Zod + Vitest + Playwright** | Existing `web/` had zero Next.js source files (`app/` or `src/`). Switching `web/` to Vite SPA matches both the Master Build Prompt and `TECH_STACK.md`, eliminates SSR attack surface, and deploys cleanly as `web/dist/` to `https://instragramdownloaderfree.pages.dev` via `cd web && npm run deploy`. |
| 4 | **Android Stack** | **Kotlin + Jetpack Compose + Material 3 + MVVM/UDF + Room + WorkManager + DataStore + Firebase Auth + `supabase-kt 3.9.0` (stable)** | Native OS access for `ClipboardManager`, `EXTRA_IS_SENSITIVE`, Share Sheet, and battery-safe background sync. Rejects deprecated `security-crypto` and `supabase-kt 4.0.0-alpha-1`. |
| 5 | **Custom Keyboard (IME)** | Deferred as optional future module (not mandatory) | Keeps v1 lean and avoids extra keyboard permission friction; foreground capture, Share Sheet, and manual entry cover all required capture paths safely. |
| 6 | **Payments** | Architecture implemented server-side (`private.feature_catalog`, `user_entitlements`, `payment-webhook`); no prices or live charges enabled | Prompt forbids inventing prices/plans or spending money without authorization. |
| 7 | **AI Image Provider** | Pluggable adapter in `supabase/functions/_shared/provider.ts` (`replicate` in prod, `mock` for local tests only) | Provider secrets remain strictly server-side; no paid API calls made during build/testing. |
| 8 | **Remote Deployments** | Zero automatic deploys to Supabase remote or Cloudflare Pages | User explicitly requested manual `npm run deploy` and Supabase account-switch confirmation before touching any remote account. |
| 9 | **Deployment Target** | `https://instragramdownloaderfree.pages.dev` via `cd web && npm run deploy` | Lowercase project name required by Cloudflare Pages. Uses `cf pages create` once + `npx wrangler pages deploy` inside `web/scripts/deploy.mjs` while `cf pages deploy` remains args-only in beta. |

See also: [TECH_STACK.md](../TECH_STACK.md), [STACK_COMPARISON.md](../STACK_COMPARISON.md), [SYSTEM_ARCHITECTURE.md](../SYSTEM_ARCHITECTURE.md), [ARCHITECTURE_DECISIONS.md](../ARCHITECTURE_DECISIONS.md).
