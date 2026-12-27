# ARCHITECTURE_DECISIONS.md — Decision Records (ADRs)

Concise records of the 10 required architectural decisions, alternatives considered, rationale, risks, and migration paths.

---

### ADR-001: Native Kotlin + Jetpack Compose + Room + Hilt for Android
- **Decision:** Native Kotlin `2.3.20`, Jetpack Compose BOM `2026.11.01`, MVVM/UDF, Room `2.8.5`, WorkManager `2.12.0`, DataStore `1.3.0`, Hilt `2.61`, `supabase-kt` **`3.9.0`** (stable) + Ktor `3.6.3`.
- **Alternatives Rejected:** Flutter, React Native, XML Views, SQLDelight, Koin, `supabase-kt 4.0.0-alpha-1`, Room `3.x` RC.
- **Rationale:** Deepest OS integration (`ClipboardManager`, Share Sheet, optional `InputMethodService`, Keystore, sensitive clip extras) with lowest battery/memory overhead and zero alpha dependencies.
- **Risk / Mitigation:** Two UI codebases if iOS is ever added. *Mitigation:* Backend RPC contract is platform-agnostic (`supabase-swift` supports `accessToken` directly).

---

### ADR-002: Static React SPA on Cloudflare Pages (`instragramdownloaderfree.pages.dev`)
- **Decision:** Deploy pure static assets to Cloudflare Pages project **`instragramdownloaderfree`** (`https://instragramdownloaderfree.pages.dev`) via manual `npm run deploy` (`cd web && npm run deploy`). Target stack is **React 19 + Vite 8.4 + TypeScript + Tailwind CSS 4 + TanStack Query + Zod + Motion 15**. *(Existing `web/package.json` pins `next@16.5.3` — static export `output: 'export'` is an acceptable low-churn bridge before finalizing Vite vs Next.)*
- **Alternatives Rejected:** SSR Next.js server runtime, Vercel hosting, unrequested Pages Functions server layer.
- **Rationale:** The app is an authenticated dashboard interacting with browser Clipboard APIs and Supabase directly. Static hosting eliminates SSR attack surface, keeps costs minimal, and matches the user's explicit `.pages.dev` domain and manual `npm run deploy` workflow.
- **CLI Note:** `cf` CLI `v1.0.0-rc.7` creates/manages the project (`cf pages create --name instragramdownloaderfree --production-branch main`), while `npx wrangler pages deploy` performs direct static asset upload because `cf pages deploy` currently validates arguments only.
- **Risk / Mitigation:** Cloudflare recommends Workers Static Assets for brand-new non-`.pages.dev` projects. *Mitigation:* Pure static output (`dist/` or `out/`) migrates to Workers Static Assets (`cf deploy`) in minutes with zero app changes.

---

### ADR-003: Single Shared Backend on Supabase (Postgres 17 + Edge Functions + Storage + Cron)
- **Decision:** Supabase owns all database tables, RLS policies, Realtime broadcasts, hourly `pg_cron` expiration, private Storage (`admin-image-jobs`), and privileged Edge Functions (Deno 2).
- **Alternatives Rejected:** Firebase Firestore, custom Node.js API server, splitting business logic across Cloudflare Workers + Supabase.
- **Rationale:** Relational integrity (`CHECK` constraints, immutable triggers, cascading deletes), DB-enforced RLS, and zero duplication of secrets/runtimes.
- **Risk / Mitigation:** Vendor/platform limits on Edge Function CPU or `pg_cron` reliability. *Mitigation:* Standard Postgres migrations + `private.cleanup_runs` monitoring + opportunistic sweep fallback inside `admin-image-enhancer`.

---

### ADR-004: Cloudflare Scope (Static Hosting & TLS Only in v1)
- **Decision:** Use Cloudflare strictly for Pages static hosting, global CDN, and TLS (`instragramdownloaderfree.pages.dev`). Do **not** add D1, R2, Queues, or duplicate Worker APIs in v1.
- **Alternatives Rejected:** Putting D1 alongside Postgres (dual-DB split brain) or duplicating Supabase Edge Functions on Workers.
- **Rationale:** Avoids multiple databases and split authentication/secrets.
- **Future Trigger:** Add Cloudflare Turnstile (bot protection) or R2 (if high-volume media storage costs exceed Supabase Storage) only when measured traffic justifies it.

---

### ADR-005: Firebase Auth + Supabase Third-Party Auth (Honoring Existing Migration)
- **Decision:** Use **Firebase Auth** (Google OAuth, Email/Password, MFA via Identity Platform) as the identity provider, paired with **Supabase Third-Party Auth** and `text` UIDs across all tables.
- **Alternatives Rejected:** Reverting to native Supabase Auth (contradicts repo migration and user's choice), Clerk/Auth0 (extra vendor cost).
- **Rationale:** Seamless native Android Google Sign-In, built-in MFA (`firebase.sign_in_second_factor`), and already migrated & locally verified across all 6 SQL migrations and Edge Functions.
- **Risk / Mitigation:**
  1. Missing `role: 'authenticated'` custom claim causes requests to execute as `anon` and fail RLS → enforce via Firebase Blocking Function or `onCreate` Cloud Function + backfill script.
  2. Self-hosted Supabase shares Firebase's public signing keys → attach `AS RESTRICTIVE` `iss`/`aud` RLS policy if ever self-hosting.
  3. No `auth.sessions` table for instant token kill → `revoke_device` immediately blocks device sync RPCs on every call; add Firebase Admin `revokeRefreshTokens()` only if global instant sign-out is needed.

---

### ADR-006: Realtime + Snapshot Reconciliation (+ Optional FCM Wakeup)
- **Decision:** Supabase Realtime for foreground web updates; `pull_clipboard_items` full snapshot reconciliation on focus/reconnect/WorkManager; optional FCM silent wakeup for Android (never carrying clipboard text).
- **Alternatives Rejected:** FCM-only delivery (unreliable under OEM throttling), custom WebSocket server (battery & ops cost), continuous Android background polling (OS restricted).
- **Rationale:** Guarantees eventual consistency across disconnections without violating Android battery/clipboard policies.

---

### ADR-007: Local-First Database (Room Outbox) + Single Cloud Database (Postgres)
- **Decision:** Room `2.8.5` acts as the Android local source of truth and offline outbox; Postgres 17 is the cloud source of truth. Conflict resolution uses immutable `id` (UUID), SHA-256 `content_hash` dedupe, and server-clamped `captured_at` (never extending `expires_at`).
- **Alternatives Rejected:** Cloud-only Android app (breaks offline & guest modes), CRDT engine (overkill for immutable append/delete clipboard items).
- **Risk / Mitigation:** Account switching could leak cached data → mandatory wipe of account-scoped Room rows, WorkManager tasks, and query caches on sign-out.

---

### ADR-008: Data Protection — Conventional Encrypted Cloud Storage vs True E2EE
- **Decision:** **v1 uses TLS in transit + AES-256 encryption at rest (Supabase managed) + strict RLS + server-side sensitive-content blocking + optional SQLCipher (`4.22.0`) on Android + Android Keystore/Tink.** Defer true client-side End-to-End Encryption (E2EE) to a documented optional v2 tier.
- **Alternatives Rejected:** Custom home-grown crypto (prohibited), `androidx.security:security-crypto` (deprecated).
- **Rationale / Trade-offs:** True E2EE prevents server-side `looks_sensitive()` filtering, server-side search/indexing, and automatic `content_hash` deduplication, and adds complex cross-device recovery-key UX (lost passphrase = permanently lost clipboard history). Keeping server-side filtering + immutable 15-day deletion gives stronger practical safety against accidental secret leakage for typical users while remaining simple and maintainable.
- **Migration Path to E2EE:** Add `content_ciphertext` + `enc_version` + `device_key_id` columns (using vetted libs like Tink / WebCrypto AES-GCM with user-managed recovery key) without altering table ownership/RLS or expiration mechanics.

---

### ADR-009: Custom Admin Route `/dheerajcarpentercreatedadmin` & Strict Isolation
- **Decision:** Never use `/admin`. Place the isolated, lazy-loaded admin module strictly at **`/dheerajcarpentercreatedadmin`**, backed by `admin-image-enhancer` Edge Function verifying RS256 Firebase JWT + MFA claim + `private.user_roles`.
- **Alternatives Rejected:** Standard `/admin` route, client-side feature flag hiding admin UI, sharing entitlements table for admin tools.
- **Rationale:** Matches explicit user requirement and enforces defense in depth — URL secrecy is never relied on for security.

---

### ADR-010: Dual Native Motion Systems (Grounded in `animate` & `better-motion` Skills)
- **Decision:** Web uses **CSS Transitions + Motion (`motion/react` `15.0.3`)**; Android uses **Jetpack Compose Animation**. Follow shared tokens: frequency gate (no animation on 100+/day shortcuts), `transform`/`opacity` only, `cubic-bezier(0.23, 1, 0.32, 1)`, press scale `0.96`, `bounce: 0` springs, `prefers-reduced-motion` / `MotionConfig reducedMotion="user"`.
- **Alternatives Rejected:** GSAP, Rive, Lottie (unnecessary bundle weight for v1 dashboard UI).
- **Risk / Mitigation:** Over-animating clipboard rows makes rapid copy workflows feel sluggish → enforce ≤150ms or instant transitions on high-frequency list interactions and audit slowed down before shipping.

---

## Cost & Growth Triggers (What to Watch / Replace Later)

| Bottleneck | Early Warning Sign | Planned Upgrade / Change |
|---|---|---|
| Identity Platform MFA SMS | SMS verification bill rises | Default admins to **TOTP MFA** (free/much cheaper than SMS) |
| AI Image Enhancer Spend | Monthly Replicate invoice spike | Per-admin quotas already enforced (20/hr, 5 active); tighten daily cap or swap adapter model |
| Supabase Realtime / DB Size | Approaching connection or storage tier | Enforce `pull_clipboard_items` limits, confirm `pg_cron` `cleanup_runs` succeeds hourly, upgrade Postgres compute |
| `cf pages deploy` Evolution | `cf` CLI exits beta with native direct upload | Replace `npx wrangler pages deploy` inside `web/scripts/deploy.mjs` with native `cf` upload command |
