# TECH_STACK.md — Universal Clipboard (Slip)

> **Scope:** Technology selection & architecture baseline only. No application UI, Android project, or remote deployments are created by this document.
> **Custom Admin Route:** Always use **`/dheerajcarpentercreatedadmin`** (never `/admin`).
> **Deployment Target:** **`https://instragramdownloaderfree.pages.dev`** (manual deploy via `npm run deploy` inside `web/`).
> **Supabase Account Switch Notice:** Run `supabase logout && supabase login` and `supabase link --project-ref <new-project-ref>` **before** making any remote Supabase changes.

---

## 1. Local Development Environment (Inspected)

Observed directly on this machine (`macOS`, `aarch64`):

| Tool / SDK | Observed Version / Path | Status |
|---|---|---|
| Node.js | `v26.15.0` | Ready |
| npm | `11.21.3` | Ready |
| Deno | `2.9.8` (stable, `aarch64-apple-darwin`) | Ready (Edge Function checks) |
| Java (JDK) | OpenJDK `21.0.11` (JetBrains Runtime `JBR-21.0.11`) | Ready |
| `adb` / `sdkmanager` | `/opt/homebrew/bin/adb`, `/opt/homebrew/bin/sdkmanager` | Installed |
| Android SDK dirs | `~/Library/Android/sdk`, `/opt/homebrew/share/android-commandlinetools` | Present, **`ANDROID_HOME` & `ANDROID_SDK_ROOT` unset** |
| `gradle` | Not globally installed | Use Gradle Wrapper (`./gradlew`) when creating Android project |
| Cloudflare CLI (`cf`) | `v1.0.0-rc.7` (update `v1.4.0` available) | Authenticated (`pages:write`, `workers:write`) |
| `wrangler` | Not globally installed | Invoke via `npx wrangler` only for `pages deploy` direct upload |
| Supabase CLI | `v3.4.0` (update `v3.8.0` available) | Installed (switch account before remote operations) |
| Firebase CLI | `16.0.1` | Installed |
| Motion Skills | `animate`, `better-motion`, `apple-design`, `expo-animation`, `fixing-motion-performance`, `improve-animations` | Read & incorporated into motion architecture |

---

## 2. Finalized Technology Stack

Status labels: **Essential** (required for v1), **Recommended** (strongly advised for reliability/security), **Optional** (future expansion only).

### 2.1 Android Application (Native)

| Layer | Selection | Version / Line | Status | Why |
|---|---|---|---|---|
| Language | **Kotlin** | `2.3.20` (stable) | Essential | Official Android language, coroutines, null safety, direct OS API access |
| UI Framework | **Jetpack Compose + Material 3** | Compose BOM `2026.11.01` (`1.13.x` / M3 `1.5.x`) | Essential | Declarative UI, native `AnimatedVisibility`/spring animations, strong accessibility |
| Architecture | **MVVM + Unidirectional Data Flow (UDF)** | `StateFlow` + `SharedFlow` | Essential | Clear state ownership, predictable Compose recomposition, easy unit testing |
| Concurrency | **Kotlin Coroutines + Flow** | Bundled with Kotlin/AndroidX | Essential | Structured concurrency for Room, network sync, and clipboard events |
| Dependency Injection | **Hilt** (`androidx.hilt`) | `2.61` / `androidx.hilt` `1.4.0` (KSP) | Recommended | Compile-time safety, first-class ViewModel & WorkManager integration |
| Local Database | **Room** | `2.8.5` (stable, KSP) | Essential | Mature offline-first outbox, reactive `Flow` queries, migration tests. *(Avoid Room 3 RC for v1.)* |
| Local DB Encryption | **SQLCipher for Android** (optional hardening) | `4.22.0` (stable) | Recommended | Encrypts local clipboard history at rest; keyed via Android Keystore / Tink |
| Preferences | **Jetpack DataStore (Preferences)** | `1.3.0` (stable) | Essential | Async, coroutine-safe storage for device ID, sync pause toggle, capture mode. *(Replaces deprecated `EncryptedSharedPreferences`.)* |
| Crypto / Key Management | **Android Keystore + Google Tink** | Active stable | Essential | Replaces deprecated `androidx.security:security-crypto` (`1.1.0` deprecated) |
| Background Sync | **WorkManager** | `2.12.0` (stable) | Essential | OS-compliant retry queue with network constraints and backoff |
| Networking / Backend SDK | **supabase-kt 3.x (stable)** + **Ktor Client** | `io.github.jan-tennert.supabase:bom:3.9.0` + Ktor `3.6.3` | Essential | Stable production line with `accessToken` support for Firebase ID tokens. *(Do NOT adopt `4.0.0-alpha-1`.)* |
| Authentication | **Firebase Auth (Android SDK)** | Firebase BoM `35.3.0` | Essential | Matches existing backend migration; native Google Sign-In/Credential Manager + MFA |
| Push Wakeup | **Firebase Cloud Messaging (FCM)** | Firebase BoM `35.3.0` | Optional | Best-effort silent wakeups to trigger WorkManager reconciliation; never carries clipboard text |
| Clipboard Integration | **Android `ClipboardManager` + Share Sheet (`ACTION_SEND`)** | Native SDK | Essential | Only policy-compliant capture without background exploits or Accessibility API abuse |
| Optional IME | **`InputMethodService`** | Native SDK | Optional | Opt-in clipboard keyboard only — never mandatory, never logs typed input |
| Monetization (Future) | **Google Play Billing Library** | **`8.x+` required** | Optional | Mandatory if distributing paid digital features via Google Play (v7 rejected after Nov 1, 2026) |
| Abuse Protection (Future) | **Play Integrity API** | Active stable | Optional | Attests genuine app binary for sensitive endpoints / purchase flows |
| Animation | **Jetpack Compose Animation** | Built-in (Compose BOM `2026.11.01`) | Essential | Native `AnimatedVisibility`, `animateContentSize`, `updateTransition`, spring physics |
| Testing | **JUnit + Coroutines Test + Room Migration Test + Compose UI Test** | AndroidX Test stable | Essential | Covers offline queue, expiry rules, account-switch wipe, and UI states |

### 2.2 Website Application

| Layer | Selection | Version / Line | Status | Why |
|---|---|---|---|---|
| Language | **TypeScript** | `5.9.3` (in `web/package.json`) | Essential | Strict typing across RPC payloads, entitlements, and admin responses |
| UI Framework | **React** | `19.3.1` (in `web/package.json`) | Essential | Existing repo choice; pairs cleanly with Motion, TanStack Query, and Vite |
| Build Tool (Target) | **Vite** *(or keep Next.js static export)* | Vite `8.4.x` / Next.js `16.5.3` | Essential | Dashboard is a client-authenticated SPA deployed statically to `instragramdownloaderfree.pages.dev`. See `ARCHITECTURE_DECISIONS.md` ADR-002 |
| Routing | **React Router** *(if Vite)* / App Router static export *(if Next.js)* | Stable | Essential | Lazy-loads the isolated admin module at `/dheerajcarpentercreatedadmin` only after server auth verification |
| Server State / Cache | **TanStack Query** | `5.108.x` | Recommended | Optimistic copy/delete, reconnect refetch, stale cache wipe on logout |
| Client UI State | **Zustand** | `5.x` | Optional | Lightweight state for search filters, sync pause banner, and modal state |
| Schema Validation | **Zod** | `4.6.x` (stable root import) | Essential | Runtime validation of API/RPC responses and clipboard paste payloads |
| Styling | **Tailwind CSS** | `4.3.x` (CSS-first `@theme`) | Essential | Fast monochrome minimal design system with exact spacing/radius tokens |
| Accessible Primitives | **shadcn/ui (Radix UI)** | Copy-in source | Recommended | Accessible dialogs, dropdowns, focus management, keyboard navigation |
| Motion | **Motion for React (`motion`)** + **CSS Transitions** | `15.0.3` (in `web/package.json`, import `motion/react`) | Essential | GPU-composited layout/exit/spring motion; CSS transitions for high-frequency hover/press (`animate` & `better-motion` skills) |
| Browser Clipboard | **Async Clipboard API (`navigator.clipboard`) + manual paste fallback** | Web Standard | Essential | Explicit user-gesture read/write; honest fallback when permission is denied |
| Authentication | **Firebase Auth Web SDK** | Firebase JS SDK (modular v11/v12 stable) | Essential | Google OAuth + Email/Password + MFA (`sign_in_second_factor`), feeds ID token to Supabase `accessToken` |
| Backend SDK | **`@supabase/supabase-js`** | `2.121.0` (in `web/package.json`) | Essential | Typed Postgres RPCs, Realtime channels, and Edge Function calls via `accessToken` |
| Unit Testing | **Vitest + Testing Library** | Latest stable matching Vite | Essential | Fast unit tests for expiry filtering, search, sensitive-content heuristics |
| E2E Testing | **Playwright** | `1.66.1` (in `web/package.json`) | Essential | Real browser flows: guest/auth boundaries, Realtime sync, `/dheerajcarpentercreatedadmin` denial |

### 2.3 Cloud Backend (Shared)

| Layer | Selection | Version / Status | Status | Why |
|---|---|---|---|---|
| Database | **Supabase PostgreSQL** | Postgres `17` (local & cloud) | Essential | Single source of truth, ACID transactions, Row Level Security, triggers, CHECK constraints |
| Identity Provider | **Firebase Auth (Identity Platform)** | Active (already migrated in repo) | Essential | Integrated with Supabase via **Third-Party Auth** (`auth.third_party.firebase`); custom claim `role: 'authenticated'`; built-in MFA |
| Authorization | **PostgreSQL RLS + Sealed `private` Schema + Server RPCs** | Native Postgres 17 | Essential | Enforces tenant isolation (`((select auth.jwt()) ->> 'sub')`), immutable 15-day expiry, and admin role separation |
| Realtime | **Supabase Realtime** | Built-in | Essential | Live `clipboard_items` broadcasts to authenticated web clients (RLS-enforced) with reconciliation fallback |
| Scheduled Cleanup | **Supabase Cron (`pg_cron` + `pg_net`)** | Built-in | Essential | Runs `run_cleanup_expired()` hourly (even with zero client visits) and dispatches storage sweeps |
| Privileged API / Edge | **Supabase Edge Functions (Deno 2)** | Deno `2.9.8` | Essential | Verifies Firebase RS256 ID tokens via Google JWKS (`_shared/firebase.ts`), handles account deletion, payment webhooks, and admin AI image jobs |
| Private Object Storage | **Supabase Storage** | Private bucket `admin-image-jobs` | Essential | Zero client policies; server-only uploads and 300s signed URLs for admin image jobs |
| AI Image Processing | **Pluggable Provider Adapter (Replicate API behind server secret)** | Adapter in `_shared/provider.ts` | Optional (Admin-only) | Provider-agnostic; requires privacy/retention review before enabling in production; `mock` only in local tests |
| Payments (Future) | **Modular HMAC Webhook Receiver** | `payment-webhook` Edge Function | Optional | Supports `generic` HMAC contract and `stripe` signature adapter; no hardcoded prices or plans |

### 2.4 Infrastructure, Hosting & Tooling

| Layer | Selection | Status | Notes |
|---|---|---|---|
| Web Hosting | **Cloudflare Pages** (`https://instragramdownloaderfree.pages.dev`) | Essential | User-selected target. Project names must be lowercase (`instragramdownloaderfree`). Manual deploy via `cd web && npm run deploy` |
| Cloudflare CLI | **`cf` (`v1.0.0-rc.7`)** + **`npx wrangler pages deploy`** fallback | Essential | Use `cf` for project creation/management; `npx wrangler pages deploy` only for direct static directory upload because `cf pages deploy` currently validates args only |
| DNS / HTTPS | **Cloudflare TLS (`.pages.dev`)** + Supabase HTTPS | Essential | Automatic HTTPS, HSTS, strict CORS allowlist |
| CI/CD (Future) | **GitHub Actions** | Recommended | Automated `tsc`, Vitest, Deno check, backend security tests, Android unit tests (no auto-deploy without approval) |
| Monitoring / Logs | **Supabase Logs & Advisors + `private.cleanup_runs` + `private.admin_audit_logs`** | Essential | **Never** log clipboard text or image bytes |
| Secrets Management | **Supabase Secrets + `.env.local` (gitignored) + Cloudflare Pages Secrets** | Essential | Never put `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_SECRET_KEY`, or Firebase private keys in client bundles |

---

## 3. Dependency Stability & Compatibility Matrix

| Dependency | Version | Stability | License | Key Compatibility / Caveats |
|---|---|---|---|---|
| Kotlin | `2.3.20` | Stable | Apache-2.0 | Align KSP and Compose Compiler versions |
| Compose BOM | `2026.11.01` | Stable | Apache-2.0 | Pins Compose `1.13.x` and Material 3 `1.5.x` |
| Room | `2.8.5` | Stable | Apache-2.0 | Use KSP (not KAPT). Room `3.x` (`androidx.room3`) is RC — defer until stable |
| WorkManager | `2.12.0` | Stable | Apache-2.0 | Battery-safe; subject to Android Doze/App Standby |
| DataStore | `1.3.0` | Stable | Apache-2.0 | Replaces deprecated `EncryptedSharedPreferences` |
| SQLCipher Android | `4.22.0` | Stable | BSD-style | Do not jump to `5.0.0-rc.1` before GA |
| `androidx.security:security-crypto` | `1.1.0` | **Deprecated** | Apache-2.0 | **Rejected.** Use Android Keystore + Tink + DataStore |
| `supabase-kt` | `3.9.0` | **Stable** | MIT | `io.github.jan-tennert.supabase`. **Reject `4.0.0-alpha-1`** (`io.supabase`) for production |
| Ktor Client | `3.6.3` | Stable | Apache-2.0 | Engine compatible with `supabase-kt` 3.9.0 |
| Hilt | `2.61` | Stable | Apache-2.0 | Pair with `androidx.hilt` `1.4.0` for Compose + WorkManager |
| Firebase Android BoM | `35.3.0` | Stable | Apache-2.0 | Manages `firebase-auth`, `firebase-messaging` |
| Play Billing Library | `8.x+` | Stable (Required) | Google Play Terms | Billing v7 is deprecated and rejected by Play Console after Nov 1, 2026 |
| React | `19.3.1` | Stable | MIT | Matches `web/package.json` |
| TypeScript | `5.9.3` | Stable | Apache-2.0 | Matches `web/package.json` |
| Vite | `8.4.x` | Stable | MIT | Rolldown bundler; ideal for static SPA on Pages |
| Next.js | `16.5.3` | Stable | MIT | Current `web/package.json`; use `output: 'export'` if deploying statically to Pages |
| Tailwind CSS | `4.3.x` | Stable | MIT | CSS-first `@import "tailwindcss";` + `@theme` |
| TanStack Query | `5.108.x` | Stable | MIT | React 19 compatible |
| Zod | `4.6.x` | Stable | MIT | Stable root import `import { z } from 'zod'` |
| Motion (`motion`) | `15.0.3` | Stable | MIT | Import from `motion/react`; wrap root in `<MotionConfig reducedMotion="user">` |
| `@supabase/supabase-js` | `2.121.0` | Stable | MIT | Use `accessToken` callback with Firebase ID token (do not mix with `supabase.auth`) |
| Playwright | `1.66.1` | Stable | Apache-2.0 | Matches `web/package.json` |
| `cf` CLI | `1.0.0-rc.7` (latest `1.4.0`) | Beta/RC | Apache-2.0 | `cf pages deploy` validates args only; use `npx wrangler pages deploy` for direct static upload |

---

## 4. Motion System Design (Grounded in Installed Skills)

Derived directly from the installed `animate` and `better-motion` skills:

### Core Rules
1. **Frequency Gate:** High-frequency actions (keyboard shortcuts, row hover, typing in search, instant tab content swap) get **no animation** or `≤150ms` opacity/color transition only. Expressive motion is reserved for first load, item arrival, copy confirmation, empty states, and admin image preview transitions.
2. **Properties:** GPU-composited **`transform`, `opacity`, `clip-path`, and `filter`** only. Never `transition: all`, never animate `width`/`height`/`margin`/`padding`/`top`/`left` (use measured height only for rare accordions).
3. **Timing & Springs:**
   - Default UI curve: `cubic-bezier(0.23, 1, 0.32, 1)` (`ease-out`) — **never `ease-in`** on UI entrances.
   - Drawer curve: `cubic-bezier(0.32, 0.72, 0, 1)`.
   - Durations: press `100–150ms`, tooltips `150ms`, dropdowns `250ms` enter / `150ms` exit, modals/drawers `350–450ms` enter / shorter exit.
   - Press scale: **`0.96`** (`:not(:disabled)`).
   - Entrance scale: never `scale(0)`; tooltips/dropdowns start from `0.96–0.97`, modals/panels from `0.98–0.99`.
   - Springs: `{ type: "spring", duration: 0.3, bounce: 0 }` (small swaps), `0.4` (tab indicator), `0.45` (drawer) — **`bounce: 0` always**.
   - Contextual icon swaps (e.g., Copy → Copied): cross-fade with `scale: 0.25 → 1`, `opacity: 0 → 1`, `blur: 4px → 0px`, `0.3s` spring (or `300ms cubic-bezier(0.2, 0, 0, 1)` CSS fallback).
4. **Reduced Motion & Pointer Gating:**
   - Web: Wrap app in `<MotionConfig reducedMotion="user">`, branch on `useReducedMotion()` for `filter` transitions, and gate hover effects inside `@media (hover: hover) and (pointer: fine)`.
   - Android: Respect system animator duration scale (`Settings.Global.ANIMATOR_DURATION_SCALE`); provide instant/opacity fallback.
5. **Single Responsibility:**
   - **Web:** Native CSS transitions for hover/press/toggles + **Motion (`motion/react`)** for layout, `AnimatePresence`, exits, and shared-element previews. No GSAP, Rive, or Lottie needed in v1.
   - **Android:** Native **Jetpack Compose Animation** APIs only (`AnimatedVisibility`, `animateContentSize`, `updateTransition`, `animateFloatAsState`).

---

## 5. Official Documentation References

- Android Jetpack Compose BOM: https://developer.android.com/develop/ui/compose/bom
- Android Room Releases: https://developer.android.com/jetpack/androidx/releases/room
- Android WorkManager: https://developer.android.com/topic/libraries/architecture/workmanager
- Android Clipboard Privacy (API 29+): https://developer.android.com/develop/ui/views/touch-and-input/copy-paste
- Android `InputMethodService`: https://developer.android.com/develop/ui/views/touch-and-input/creating-input-method
- Google Play Billing Library: https://developer.android.com/google/play/billing
- Supabase Third-Party Auth (Firebase): https://supabase.com/docs/guides/auth/third-party/firebase-auth
- Supabase Postgres RLS: https://supabase.com/docs/guides/database/postgres/row-level-security
- Supabase Cron: https://supabase.com/docs/guides/cron
- `supabase-kt`: https://supabase.com/docs/reference/kotlin/introduction
- Firebase Auth Custom Claims: https://firebase.google.com/docs/auth/admin/custom-claims
- Cloudflare `cf` CLI: https://developers.cloudflare.com/cf/
- Cloudflare Pages Direct Upload: https://developers.cloudflare.com/pages/get-started/direct-upload/
- Motion for React: https://motion.dev/docs/react
- Tailwind CSS v4: https://tailwindcss.com/docs
- Zod v4: https://zod.dev/
