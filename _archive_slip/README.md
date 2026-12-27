# Slip — Universal Clipboard

**Slip** is a free, privacy-first universal clipboard ecosystem connecting a **native Android app** and a **responsive web dashboard** through **Firebase Auth + Supabase Postgres 17**, with automatic 15-day expiration and a protected private admin workspace.

## Stack

- **Web (`web/`):** React 19, TypeScript, Vite, React Router, TanStack Query, Tailwind CSS v4, Motion (`motion/react`), Zod v4, Vitest, Playwright.
- **Android (`android/`):** Kotlin, Jetpack Compose, Material 3, MVVM/UDF, Room, WorkManager, DataStore, Firebase Auth, `supabase-kt` 3.x (stable), Ktor, Share Sheet (`ACTION_SEND`).
- **Backend (`supabase/`):** Postgres 17 with RLS, Firebase Auth (Third-Party Auth), Realtime, Edge Functions (Deno 2), private Storage (`admin-image-jobs`), `pg_cron` hourly expiration.
- **Hosting:** Cloudflare Pages (`https://instragramdownloaderfree.pages.dev`) via manual `cd web && npm run deploy`.

## Repository Layout

```text
.
├── android/                  # Native Kotlin + Jetpack Compose app (Guest + Cloud Sync + Share Sheet)
├── web/                      # React + Vite SPA (Dashboard, Devices, Settings, lazy /dheerajcarpentercreatedadmin)
├── supabase/                 # Postgres migrations (Firebase text UIDs), config.jsonc, Edge Functions
├── tests/                    # Backend security tests & Playwright E2E tests
├── scripts/                  # local-bootstrap.sh, supabase-sql-deploy.sh, drop-legacy-uuid-schema.sql
├── docs/                     # PROJECT.md, SECURITY.md, design.md, SYNC_PROTOCOL.md, DECISIONS.md
├── TECH_STACK.md             # Verified dependency versions & compatibility matrix
├── STACK_COMPARISON.md       # Side-by-side technology comparisons
├── SYSTEM_ARCHITECTURE.md    # Mermaid diagrams & data flow
└── ARCHITECTURE_DECISIONS.md # ADR-001 through ADR-010
```

## Quick Commands

### Web Dashboard
```bash
cd web
npm run dev      # Local dev server (http://localhost:3000)
npm test         # Vitest unit tests
npm run lint     # TypeScript check
npm run build    # Production static build -> web/dist/
npm run deploy   # Manual deploy to instragramdownloaderfree.pages.dev
```

*(First-time Cloudflare Pages project creation: `cf pages create --name instragramdownloaderfree --production-branch main`.)*

### Supabase Backend & SQL Deploy
```bash
# Switch Supabase account before making remote changes
supabase logout
supabase login
supabase link --project-ref <NEW_PROJECT_REF>

# Local stack
supabase start
supabase db reset
./scripts/local-bootstrap.sh

# Deploy SQL migrations directly from terminal (no dashboard needed)
./scripts/supabase-sql-deploy.sh --dry-run
./scripts/supabase-sql-deploy.sh
```

### Android App
Open `android/` in Android Studio (or configure `android/local.properties` from `android/local.properties.example` and add `android/app/google-services.json` from Firebase Console).

## Environment Setup

1. **Firebase:** Create a project, enable Google OAuth / Email auth, assign custom claim `{ role: "authenticated" }` to users (Blocking Function or `onCreate` Cloud Function), and enable MFA for admins.
2. **Web env:** Copy `web/.env.example` → `web/.env.local` (supports both `VITE_*` and `NEXT_PUBLIC_*` prefixes). Never put server keys there.
3. **Edge Functions env:** Copy `supabase/functions/.env.example` → `supabase/functions/.env` and set `FIREBASE_PROJECT_ID`, `CRON_SECRET`, `ALLOWED_ORIGINS`, etc.
4. **Supabase Third-Party Auth:** Register your Firebase Project ID under **Authentication → Third-Party Auth** (and `supabase/config.jsonc` locally).

## Security Highlights

- **Admin route:** **`/dheerajcarpentercreatedadmin`** (never `/admin`). Lazily loaded chunk, hidden from all normal UI, and independently protected by RS256 Firebase JWT + MFA + `private.user_roles` verification in Postgres.
- **No clipboard content in logs, analytics, or push notifications.**
- **Immutable 15-day expiry:** Enforced by Postgres `CHECK`, update-blocking trigger, RLS filtering, and hourly `pg_cron` deletion.
- **Legacy schema note:** If your remote DB still has the old `uuid` Supabase-Auth schema (causing `SQLSTATE 42P13`), run `./scripts/supabase-sql-deploy.sh --file scripts/drop-legacy-uuid-schema.sql` before `./scripts/supabase-sql-deploy.sh`.
