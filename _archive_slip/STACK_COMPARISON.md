# STACK_COMPARISON.md — Alternative Technology Evaluations

Each major architectural decision compares the recommended choice against at least two realistic alternatives across complexity, maintenance, performance, security, and cost.

---

## 1. Android Framework: Kotlin + Jetpack Compose vs Flutter vs React Native

| Criterion | **Kotlin + Jetpack Compose** *(Recommended)* | Flutter | React Native |
|---|---|---|---|
| Native OS integration (`ClipboardManager`, Share Sheet, `InputMethodService`, Keystore, WorkManager) | **Direct, first-class**, zero bridge latency | Requires custom MethodChannel / plugin code for IME, Share Sheet, sensitive clip extras | Requires native Kotlin modules for IME, Keystore, WorkManager, sensitive flags |
| Optional Custom Keyboard (`InputMethodService`) | Native, clean lifecycle | Poor fit (heavy engine overhead in IME process) | Poor fit (JS runtime overhead inside keyboard service) |
| Background memory & battery | Lowest (no secondary VM/engine) | Moderate (Dart VM + Skia/Impeller) | Higher (JS/Hermes + bridge) |
| Development complexity (Android-only mobile target) | Low–Medium | Medium (extra language + platform channels) | Medium (extra native bridges) |
| Maintenance & ecosystem | Official Google support, stable releases | Strong for dual iOS+Android UI | Strong for dual iOS+Android UI |
| Security & APK footprint | Smallest attack surface, smallest APK | Larger APK, extra runtime surface | Larger APK, JS bundle + native deps |
| Cost | Free (open source) | Free | Free |

**Verdict:** **Select Kotlin + Jetpack Compose.** No iOS app is in scope; cross-platform frameworks add bridge complexity and perform poorly for an optional `InputMethodService` keyboard.

---

## 2. Android UI Toolkit: Jetpack Compose vs Traditional XML Views

| Criterion | **Jetpack Compose + Material 3** *(Recommended)* | XML Views + ViewBinding |
|---|---|---|
| State synchronization | Declarative UDF (`StateFlow` → UI) | Imperative mutation, prone to stale UI |
| Motion & transitions | Built-in `AnimatedVisibility`, `animateContentSize`, springs | Fragmented (`MotionLayout`, `TransitionManager`) |
| Maintenance | Modern Android default | Legacy maintenance mode |
| Accessibility | Semantics API built in | Mature, verbose XML attributes |

**Verdict:** **Select Jetpack Compose.** Faster to build cleanly with consistent motion and minimal boilerplate.

---

## 3. Android Local Database: Room vs SQLDelight vs Realm/ObjectBox

| Criterion | **Room (`2.8.5`)** *(Recommended)* | SQLDelight | Realm / ObjectBox |
|---|---|---|---|
| Android Jetpack integration | First-class (`Flow`, Coroutines, WorkManager, Paging) | Strong KMP support | Extra SDK lifecycle |
| SQLCipher encryption support | Supported via `SupportFactory` (`sqlcipher-android 4.22.0`) | Possible, extra driver wiring | Built-in (Realm EOL/deprecated Atlas sync risks) |
| Compile-time SQL checks | Yes (KSP) | Yes (`.sq` files) | Proprietary query DSL |
| Complexity | Low | Low–Medium | Medium |
| Maintenance | Official Jetpack library | Square/Cash App maintained | Higher vendor/license risk |

**Verdict:** **Select Room `2.8.5`.** Best fit for an Android-only local-first outbox with `Flow` observation and SQLCipher compatibility. *(Defer Room 3 `androidx.room3` until out of RC.)*

---

## 4. Android Dependency Injection: Hilt vs Koin vs Manual DI

| Criterion | **Hilt (`2.61`)** *(Recommended)* | Koin (`4.2.2`) | Manual Container |
|---|---|---|---|
| Compile-time graph validation | Yes (Dagger/KSP) | Optional (compiler plugin) / runtime by default | Yes |
| WorkManager & Compose ViewModel integration | First-class (`@HiltWorker`, `hiltViewModel()`) | Good (`koinViewModel()`) | Boilerplate heavy |
| Build speed | Slightly slower (KSP codegen) | Faster | Fastest |
| Risk of missing binding crash in prod | Low (caught at compile time) | Higher without strict checks | Low |

**Verdict:** **Select Hilt.** For a security-sensitive app with WorkManager sync workers, compile-time DI verification beats minor build-time savings.

---

## 5. Website Framework: React + Vite (SPA) vs Next.js vs Astro/SvelteKit

| Criterion | **React + Vite (`8.4.x`) SPA** *(Recommended target)* | Next.js (`16.5.3`, static export or SSR) | Astro / SvelteKit |
|---|---|---|---|
| Product fit (authenticated dashboard + browser clipboard) | **Exact match** (client-side auth, Realtime, clipboard API) | SSR adds unnecessary complexity unless SEO landing pages matter | Good, but team/repo already uses React |
| Cloudflare Pages deployment (`instragramdownloaderfree.pages.dev`) | Trivial static `dist/` output, zero server adapter issues | Static export (`output: 'export'`) works well; full SSR requires Workers adapter (`vinext`/OpenNext) | Requires framework switch |
| Bundle isolation for `/dheerajcarpentercreatedadmin` | Native `React.lazy()` code-splitting chunk | Native dynamic route/import splitting | Native |
| Build speed & maintenance | Fastest builds, minimal surface | Larger surface; must stay patched (e.g., Next 16.5.2+ security fixes) | Rewrites existing `web/package.json` |
| Security posture | Pure static assets (no Node/SSR runtime attack surface) | Larger runtime surface if SSR enabled | Low (static) |

**Verdict:** **Prefer React + Vite (SPA)** for the pure authenticated dashboard on Cloudflare Pages. **Practical repo note:** `web/package.json` already pins `next@16.5.3`, so keeping Next.js with `output: 'export'` is a completely viable low-churn alternative that deploys identically as static files to `instragramdownloaderfree.pages.dev` without SSR complexity.

---

## 6. Backend Platform: Supabase (Postgres) vs Firebase (Firestore) vs Custom Node/TypeScript API

| Criterion | **Supabase (Postgres 17)** *(Recommended)* | Firebase (Firestore + Cloud Functions) | Custom Node.js / Express / Fastify |
|---|---|---|---|
| Relational modeling (users, devices, items, entitlements, audit logs) | **Excellent** (FKs, CHECK constraints, advisory locks, cascades) | Weak (denormalized NoSQL, no FKs/constraints) | Excellent (with Postgres) |
| Row-level tenant isolation | Native **Postgres RLS** enforced at DB layer | Firestore Rules (harder for complex joins/quotas) | Manual middleware (easy to miss a route) |
| Immutable 15-day expiry enforcement | `CHECK (expires_at = captured_at + interval '15 days')` + `pg_cron` | App-level logic + Firestore TTL (up to 24h lag, not strict) | Manual cron + migration ops |
| Realtime updates | Built-in Postgres CDC (RLS-enforced) | Built-in snapshot listeners | Must build WebSocket infra |
| Ops & cost (small/medium scale) | Very low (free/pro tiers, single platform) | Low initially; read/write cost spikes on search/history | Higher ops burden (hosting, patching, backups) |

**Verdict:** **Select Supabase (Postgres 17)** as the single database and backend runtime.

---

## 7. Authentication: Firebase Auth (Current Repo Choice) vs Supabase Auth vs Auth0/Clerk

| Criterion | **Firebase Auth + Supabase Third-Party Auth** *(Active in repo)* | Supabase Auth (native) | Clerk / Auth0 |
|---|---|---|---|
| Repository status | **Already migrated** across all 6 SQL migrations & Edge Functions | Previously used; would require reverting migrations | Not integrated |
| Google OAuth + Android UX | Best-in-class native Android SDK + Identity Platform | Good (`auth-kt` + Credential Manager) | Extra vendor, higher MAU cost |
| Multi-Factor Auth (MFA) | Built-in (Identity Platform, `firebase.sign_in_second_factor`) | Built-in TOTP (`aal2`, `auth.sessions`) | Built-in (paid tiers) |
| Supabase RLS ergonomics | Uses `text` UIDs + `((select auth.jwt()) ->> 'sub')` + requires custom claim `role: 'authenticated'` | Native `auth.uid()` UUID + `auth.users` FKs + `auth.sessions` | Similar third-party JWT setup |
| Token revocation granularity | Edge Functions verify RS256 JWKS; device revocation enforced per-RPC in DB | Instant `auth.sessions` deletion inside Postgres | Webhook/API sync |
| Cost | Free generous tier (note Identity Platform SMS MFA costs) | Bundled with Supabase | Free tier limits lower, scales pricier |

**Verdict:** **Keep Firebase Auth + Supabase DB** (respecting the user's explicit architecture decision already implemented in this repository). Ensure the **`role: 'authenticated'`** custom claim is assigned to every Firebase user, and use restrictive `iss`/`aud` RLS policies if ever self-hosting Supabase.

---

## 8. Privileged API Execution: Supabase Edge Functions vs Cloudflare Workers

| Criterion | **Supabase Edge Functions (Deno 2)** *(Recommended)* | Cloudflare Workers |
|---|---|---|
| Proximity to Supabase DB & Storage | Co-located with Supabase secrets/project | Separate platform & secrets to synchronize |
| Current repo status | **All 3 functions already implemented** (`account-delete`, `admin-image-enhancer`, `payment-webhook`) | Would duplicate backend runtime |
| Cold start & global edge | Fast Deno isolate | Fastest global edge |
| Duplication / complexity | **Zero duplication** (single backend platform) | Adds second backend deployment pipeline |
| Best future use | Keep core DB-coupled APIs here | Add Workers only for heavy edge caching, WAF/Turnstile, or global API proxy if needed |

**Verdict:** **Select Supabase Edge Functions** to avoid splitting backend logic and secrets across two runtimes.

---

## 9. Hosting: Cloudflare Pages (`instragramdownloaderfree.pages.dev`) vs Cloudflare Workers Static Assets vs Vercel

| Criterion | **Cloudflare Pages** *(Selected target)* | Cloudflare Workers Static Assets | Vercel |
|---|---|---|---|
| User requirement | Matches **`instragramdownloaderfree.pages.dev`** | Uses `.workers.dev` (different URL) | Different platform |
| Cost & bandwidth | Generous free tier, unlimited static bandwidth | Generous free tier | Hobby non-commercial restriction |
| CLI deployment | `cf pages create` + `npx wrangler pages deploy` (via `npm run deploy`) | `cf deploy` | `vercel deploy` |
| Static SPA performance | Global Cloudflare CDN | Global Cloudflare CDN | Global CDN |

**Verdict:** **Use Cloudflare Pages** (`instragramdownloaderfree.pages.dev`) as explicitly requested, with `npm run deploy` wired in `web/package.json`. *(Note: Cloudflare recommends Workers Static Assets for brand-new projects without a `.pages.dev` naming requirement; switching later is low-effort because the build output is pure static files.)*

---

## 10. Realtime & Wakeup Transport: Supabase Realtime + Polling/Reconciliation vs FCM-only vs WebSockets Server

| Criterion | **Supabase Realtime (Web) + WorkManager/Reconciliation (Android) + Optional FCM** *(Recommended)* | FCM Only | Custom WebSocket Server |
|---|---|---|---|
| Web foreground latency | Sub-second RLS-enforced push | Not ideal for browser dashboards | Sub-second |
| Android battery & reliability | Respects Doze; WorkManager reconciles on reconnect | Best-effort wakeup (OEM throttling possible) | Persistent socket kills battery & gets killed by OS |
| Missed-event recovery | Full snapshot RPC (`pull_clipboard_items`) | None without reconciliation API | Must build custom catch-up |
| Maintenance | Built into Supabase | Google-managed | High ops burden |

**Verdict:** **Select Supabase Realtime + snapshot reconciliation (+ optional FCM silent wakeup on Android).** Never treat FCM as guaranteed delivery.

---

## 11. Web Animation: Motion for React + CSS vs GSAP vs Rive / Lottie

| Criterion | **CSS Transitions + Motion (`motion/react`)** *(Recommended)* | GSAP | Rive / Lottie |
|---|---|---|---|
| React 19 declarative state / exit / `layoutId` | Native (`AnimatePresence`, `layoutId`, springs) | Imperative DOM refs (fights React state) | Designed for vector illustrations, not UI state |
| High-frequency hover/press | Native CSS (compositor thread, zero JS overhead) | Overkill | Wrong tool |
| Bundle size | Minimal (with `LazyMotion` if needed) | Larger, licensing nuances for some plugins | Adds runtime player + asset pipeline |
| Skill alignment | Directly matches installed `animate` & `better-motion` skills | Not required | Optional future brand mascot/onboarding only |

**Verdict:** **Select CSS Transitions + Motion for React (`15.0.3`).** Reject GSAP, Rive, and Lottie for v1 to keep dependencies lean.

---

## 12. Android Storage Encryption: Android Keystore + Tink + Optional SQLCipher vs `security-crypto`

| Criterion | **Android Keystore + Tink + DataStore (+ SQLCipher `4.22.0`)** *(Recommended)* | `androidx.security:security-crypto` (`1.1.0`) | Plaintext SharedPreferences / Room |
|---|---|---|---|
| Support status | **Active & recommended by Google** | **Officially deprecated** | Active, insecure for tokens/clipboard |
| Key corruption resilience | High (Tink + DataStore) | Known unrecoverable OEM keystore corruption | N/A |
| Protection against rooted backup extraction | Strong (with `allowBackup=false`) | Medium | Weak |

**Verdict:** **Select Android Keystore + Tink + DataStore** (and SQLCipher `4.22.0` for encrypted Room DB). **Reject `androidx.security:security-crypto`.**
