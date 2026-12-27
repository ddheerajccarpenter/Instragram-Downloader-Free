# PROJECT.md — Slip (Universal Clipboard)

## Overview
**Slip** is a free, privacy-first, cross-device universal clipboard ecosystem connecting:
- **Native Android App** (`android/`): Kotlin, Jetpack Compose, Material 3, Room, WorkManager, DataStore, Firebase Auth, `supabase-kt 3.9.0`.
- **Responsive Web Dashboard** (`web/`): React 19, TypeScript, Vite, React Router, TanStack Query, Tailwind CSS v4, Motion (`motion/react`), Zod, Vitest, Playwright.
- **Shared Backend** (`supabase/`): Postgres 17 with RLS, Firebase Auth (Third-Party Auth), Realtime, Edge Functions (Deno 2), private Storage, `pg_cron` hourly expiration.
- **Protected Admin Workspace**: Lazily loaded at **`/dheerajcarpentercreatedadmin`** (never `/admin`), backed by server-side RBAC + Firebase MFA (`admin-image-enhancer`).

## Access Levels
1. **Guest (Android local-only):** No account required. View, add, copy, delete, Share Sheet, and manage local Room history. Zero cloud uploads. Explicit opt-in migration offered after sign-in.
2. **Authenticated User:** Google OAuth / Email via Firebase Auth. Private cloud history, two-way sync, search, copy, delete, clear all, device management/revocation, sync pause, 15-day expiration, account deletion, and server-validated future entitlements.
3. **Administrator:** Assigned exclusively in `private.user_roles`. Automatically gains access to `/dheerajcarpentercreatedadmin` after server verification + MFA, including the **AI Image Enhancer** and operational cleanup/audit logs.

## Current Repository Status
- Backend migrations (`supabase/migrations/20261227000100..600.sql`), Edge Functions, and `scripts/` are complete for **Firebase Auth + Supabase DB**.
- Web SPA (`web/`) deployed manually to `https://instragramdownloaderfree.pages.dev` via `cd web && npm run deploy`.
- Native Android app (`android/`) provides full local-first guest + authenticated sync + Share Sheet + device management + expiry.
- Remote Supabase account switch required before pushing remotely (`supabase logout && supabase login && supabase link --project-ref <ref>`).
