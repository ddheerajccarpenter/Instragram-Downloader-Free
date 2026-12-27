# SYSTEM_ARCHITECTURE.md — Universal Clipboard (Slip)

> **Important:** The protected administrator route is **`/dheerajcarpentercreatedadmin`** (never `/admin`).
> **Identity Model:** **Firebase Auth** (identity, Google OAuth, MFA, RS256 ID tokens with `role: "authenticated"`) + **Supabase Postgres 17** (database, RLS, Realtime, Storage, Edge Functions, `pg_cron`).

---

## 1. High-Level System Architecture

```mermaid
flowchart TB
  subgraph Clients
    AND["Native Android App (Kotlin + Compose)\nRoom Outbox + WorkManager + ClipboardManager\nShare Sheet + Optional IME"]
    WEB["Responsive Web SPA\n(instragramdownloaderfree.pages.dev)\nPublic Dashboard + Protected /dheerajcarpentercreatedadmin"]
  end

  subgraph Auth["Identity Layer (Firebase Auth)"]
    FB["Firebase Auth / Identity Platform\nGoogle OAuth + Email + Admin MFA\nCustom Claim: role='authenticated'"]
    JWKS["Google Rotating Public JWKS\n(RS256 Verification)"]
  end

  subgraph Backend["Supabase Cloud Backend"]
    GW["Supabase PostgREST API\n(Third-Party Auth JWT Check)"]
    RT["Supabase Realtime\n(RLS-Enforced CDC)"]
    EF["Edge Functions (Deno 2)\n• account-delete\n• admin-image-enhancer\n• payment-webhook"]
    DB[("Postgres 17\npublic.* (RLS)\nprivate.* (Sealed Schema)")]
    ST["Private Storage Bucket\n(admin-image-jobs, 300s signed URLs)"]
    CRON["pg_cron + pg_net\nHourly Expiry & Storage Sweep"]
  end

  subgraph External["External Processors (Server-Side Only)"]
    AI["AI Image Provider\n(Replicate Adapter, Admin-Only)"]
    PAY["Payment Provider\n(Modular HMAC Webhook)"]
    FCM["FCM (Optional)\nSilent Wakeup Only"]
  end

  AND -- "Sign in / ID Token" --> FB
  WEB -- "Sign in / ID Token" --> FB
  AND -- "HTTPS RPC + Bearer Firebase JWT" --> GW
  WEB -- "HTTPS RPC + Bearer Firebase JWT" --> GW
  WEB <-- "WSS Realtime" --> RT
  AND -- "HTTPS (Account Delete)" --> EF
  WEB -- "HTTPS (Admin / Delete)" --> EF
  PAY -- "Signed HMAC Webhook" --> EF
  EF -- "Verify RS256 JWT" --> JWKS
  EF -- "Service-Role RPC" --> DB
  EF -- "Upload / Sign / Delete" --> ST
  EF -- "Image Job (No Client Keys)" --> AI
  GW --> DB
  RT --> DB
  CRON --> DB
  CRON -- "x-cron-secret POST ?action=sweep" --> EF
  DB -. "Optional wakeup trigger" .-> FCM
  FCM -. "No clipboard text" .-> AND
```

---

## 2. Authentication & Authorization Boundaries

```mermaid
flowchart LR
  GUEST["Guest User\n(No Account)"] --> LOCAL["Local Android Room DB Only\nNo Cloud Sync / No Uploads"]
  LOCAL -- "Explicit opt-in migration\nafter sign-in" --> USER["Authenticated User\nFirebase JWT (role='authenticated')"]
  USER --> RLS["Postgres RLS\n((select auth.jwt()) ->> 'sub') = user_id\n& expires_at > now()"]
  USER -- "Denied (403)" --> ADMIN_API["Admin Edge Function\n/dheerajcarpentercreatedadmin"]
  ADMIN["Administrator\nFirebase JWT + MFA Claim\n+ Row in private.user_roles"] --> VERIFY["Edge Function verifies:\n1. RS256 Sig + iss + aud + exp\n2. firebase.sign_in_second_factor\n3. Postgres admin_verify_context()"]
  VERIFY --> ADMIN_API
```

| Role | Entry Point | Allowed Capabilities | Explicitly Denied |
|---|---|---|---|
| **Guest** | Android app without login | Local clipboard view, copy, delete, manual capture, Share Sheet, local settings | Cloud history, cross-device sync, paid features, admin routes |
| **Normal User** | Normal Google / Email login | Own cloud history, two-way sync, search, copy, delete, clear all, device management, pause sync, account deletion, eligible paid entitlements | Other users' rows, modifying `user_entitlements` or `private.*`, `/dheerajcarpentercreatedadmin`, AI Image Enhancer |
| **Administrator** | Normal login (NO separate public login page) | Everything a Normal User can do **plus** protected `/dheerajcarpentercreatedadmin` workspace & AI Image Enhancer | Bypassing MFA (unless `FIREBASE_REQUIRE_MFA=false` locally), accessing other admins' image jobs |

### Custom Admin Route Policy
- **Never** expose `/admin` anywhere in routing, navigation, docs, or public UI.
- Mount the isolated, lazy-loaded admin module strictly at **`/dheerajcarpentercreatedadmin`**.
- **Security rule:** The custom URL is obscurity only, **never** the authorization boundary. Every call made from `/dheerajcarpentercreatedadmin` hits `admin-image-enhancer`, which independently verifies RS256 signature, issuer, audience, expiry, `firebase.sign_in_second_factor`, and `private.user_roles` in Postgres.

---

## 3. Two-Way Synchronization Flow

```mermaid
sequenceDiagram
  autonumber
  participant A as Android (Room + WorkManager)
  participant B as Supabase RPC & DB
  participant R as Supabase Realtime
  participant W as Web Dashboard

  Note over A: 1. Android → Website
  A->>A: Capture via foreground / Share Sheet / optional IME
  A->>A: Check sensitive metadata + local filter
  A->>A: Save locally in Room (expires_at = captured_at + 15d)
  A->>B: push_clipboard_items(device_id, items[]) [idempotent UUIDs]
  B->>B: Re-run looks_sensitive(), clamp future timestamps, dedupe content_hash
  B-->>A: Per-item status (synced / existing / deduplicated / rejected)
  B->>R: Broadcast INSERT on public.clipboard_items
  R->>W: Live update (filtered by RLS & expires_at > now())

  Note over W: 2. Website → Android
  W->>B: push_clipboard_items(web_device_id, [item])
  B->>B: Validate + store + log metadata-only sync_event
  B-->>W: Canonical item + server expires_at
  Note over A: App open / WorkManager / optional FCM wakeup
  A->>B: pull_clipboard_items(android_device_id, limit)
  B-->>A: Complete snapshot of live items + sync_paused flag
  A->>A: Reconcile Room & purge locally expired rows (never overwrite system clipboard)
```

### Reliability & Offline Guarantees
- **Stable client-generated UUIDs** make retries idempotent (`existing`).
- **SHA-256 `content_hash` deduplication** prevents duplicates and **never** extends the original `expires_at`.
- **Snapshot truncation safety:** If `pull_clipboard_items` returns `complete: false`, clients **must not** prune absent local rows.
- **No silent clipboard overwrite:** Android stores pulled items in Room; users explicitly tap to copy to system clipboard.
- **Safe account switching:** Signing out or switching accounts wipes account-scoped Room rows, WorkManager jobs, and TanStack Query caches immediately.

---

## 4. Three-Layer 15-Day Expiration & Cleanup Flow

```mermaid
flowchart LR
  CAP["Capture Time (captured_at)\nFuture device clocks clamped to now()"] --> L1["Layer 1: Immutable DB Row\nCHECK (expires_at = captured_at + interval '15 days')\nTrigger blocks UPDATE"]
  L1 --> L2["Layer 2: Immediate Read Filtering\nRLS: expires_at > now()\npull_clipboard_items & client queries exclude expired"]
  L2 --> L3["Layer 3: Hourly Independent Cleanup\npg_cron (5 * * * *): public.run_cleanup_expired('cron')\nDeletes expired clipboard_items & 30d+ sync_events"]
  L3 --> SWEEP["Hourly Storage Sweep\npg_cron (15 * * * *): private.dispatch_image_storage_sweep()\npg_net -> admin-image-enhancer?action=sweep\nPurges expired/deleted admin-image-jobs files"]
```

- Works **even if zero users ever open the website or Android app**.
- Offline devices check `expires_at <= now` locally and refuse to upload expired items when reconnecting.
- **Backup limitation:** Physical deletion applies to live Postgres rows and Storage objects; cloud provider PITR/backups follow the provider's retention schedule and are documented honestly.

---

## 5. Data Schema Overview (Firebase `text` UIDs)

| Schema / Table | Purpose | Key / Owner Column | Client Access |
|---|---|---|---|
| `public.profiles` | Root user record & `sync_paused` preference (created lazily) | `id text PK` (Firebase UID) | `SELECT` own; `UPDATE (display_name, sync_paused)` own |
| `public.devices` | Registered Android/Web devices (max 20 active) | `(user_id text, id uuid) PK` | `SELECT` own; `UPDATE (name)` own; writes via RPC |
| `public.clipboard_items` | Immutable synced entries (`expires_at = captured_at + 15d`) | `id uuid PK`, `user_id text FK` | `SELECT` own live only; writes via RPC |
| `public.sync_events` | Metadata-only audit log (**never** stores clipboard content) | `id bigint PK`, `user_id text FK` | `SELECT` own; writes via RPC |
| `public.user_entitlements` | Server-validated feature entitlements | `id uuid PK`, `user_id text FK` | `SELECT` own; writes via `service_role` webhook RPC only |
| `private.user_roles` | Server-controlled `admin` assignments | `user_id text PK` | **Sealed** (no API role access) |
| `private.feature_catalog` | Central catalog of future paid features | `feature_key text PK` | **Sealed** |
| `private.payment_events` | Webhook idempotency ledger (hash only) | `(provider, event_id) UNIQUE` | **Sealed** |
| `private.ai_image_jobs` | Admin image enhancer job metadata & retention | `id uuid PK`, `admin_id text FK` | **Sealed** |
| `private.admin_audit_logs` | Non-sensitive admin action audit trail | `id bigint PK`, `admin_id text FK` | **Sealed** |
| `private.cleanup_runs` | History of `pg_cron` & sweep runs | `id bigint PK` | **Sealed** |
| `private.runtime_config` | Internal sweep URL & secret for `pg_net` | `key text PK` | **Sealed** |

---

## 6. Android Capture Strategy & Platform Constraints

| Mode | Policy Compliance | How It Works | Default? |
|---|---|---|---|
| **Foreground Capture** | Compliant | Read `ClipboardManager` when app has focus (Android 10+ policy) | **Yes** |
| **Share Sheet (`ACTION_SEND`)** | Compliant | User shares text/URL directly from any app into Slip | **Yes** |
| **Manual Capture / Paste** | Compliant | Explicit tap or paste field inside app | **Yes** |
| **Custom Keyboard (`InputMethodService`)** | Compliant (opt-in) | User explicitly enables/selects Slip keyboard; **never** logs typed keystrokes or passwords | Optional |
| **Accessibility API bypass** | **Prohibited** | Violates Google Play policy & privacy | **Never** |

---

## 7. Security & Privacy Controls Checklist

- **Self-hosted Supabase guard:** Because Firebase projects share Google signing keys, add an `AS RESTRICTIVE` RLS policy verifying `iss = 'https://securetoken.google.com/<project-id>'` and `aud = '<project-id>'` if ever self-hosting Supabase.
- **No clipboard content in logs/telemetry/push:** `sync_events`, `admin_audit_logs`, Edge Function errors, and FCM wakeups never include clipboard text.
- **Sensitive content filtering:** Best-effort server + client checks block likely OTPs, PINs, passwords, JWTs, API keys, private keys, and Luhn-valid card numbers.
- **Short-lived image URLs:** Admin image uploads use magic-byte sniffing (PNG/JPEG/WebP), strict size/dimension caps, per-admin hourly quotas (20/hr, 5 active), and 300s signed URLs.
- **Account deletion order:** Delete Storage files → delete `public.profiles` (cascades all tables) → delete Firebase Auth user (server-side when credentials set, or client `currentUser.delete()` when `firebase_user_deleted: false`).
