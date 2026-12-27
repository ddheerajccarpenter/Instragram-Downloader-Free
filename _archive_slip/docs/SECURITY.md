# SECURITY.md — Threat Model & Security Controls

## Authentication & Authorization
- **Identity Provider:** Firebase Auth (Google OAuth + Email/Password + MFA via Identity Platform). Every user must carry custom claim `role: 'authenticated'`.
- **Database Enforcement:** Supabase Postgres 17 enforces RLS on every `public` table using `((select auth.jwt()) ->> 'sub')` (Firebase `text` UID). Direct client writes to `clipboard_items`, `devices`, `sync_events`, and `user_entitlements` are revoked; all mutations pass through `SECURITY DEFINER` RPCs.
- **Admin Isolation:**
  - Protected route: **`/dheerajcarpentercreatedadmin`** (never `/admin`).
  - Route secrecy is **not** security. Every privileged operation calls `admin-image-enhancer`, which cryptographically verifies the RS256 Firebase ID token against Google's rotating JWKS, validates `iss`, `aud`, `exp`, `iat`, `auth_time`, `sub`, enforces `firebase.sign_in_second_factor` (MFA), and re-checks `private.user_roles` in Postgres.
  - Ordinary users (even paid subscribers) receive zero admin UI, zero admin navigation, and `403` on direct URL/API access.
- **Self-Hosted Supabase Warning:** If ever self-hosting Supabase, add `AS RESTRICTIVE` RLS policies checking `auth.jwt() ->> 'iss'` and `auth.jwt() ->> 'aud'` against your Firebase Project ID.

## Data Protection & Privacy
- **No clipboard content in logs:** `sync_events`, `admin_audit_logs`, Edge Functions, Android Logcat, and push payloads never contain clipboard text or image bytes.
- **Sensitive content filtering (best-effort):**
  - Android checks `ClipDescription.EXTRA_IS_SENSITIVE` (API 33+) and a local conservative regex filter.
  - Server re-runs `private.looks_sensitive()` on every item in `push_clipboard_items`, rejecting likely OTPs, PINs, passwords, JWTs, API keys, private keys, and Luhn-valid payment cards.
- **Immutable 15-day retention:** `expires_at = captured_at + interval '15 days'` enforced by `CHECK` constraint, update-blocking trigger, RLS filtering, and hourly `pg_cron` physical deletion.
- **Backup limitation:** Live Postgres rows and private Storage objects are physically deleted on schedule/account deletion; cloud PITR/backups expire according to the hosting provider's backup retention policy.
- **Browser security headers (`web/public/_headers`):** Strict `Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY`, `Permissions-Policy`.
- **Secrets:** Never commit `.env`, `.env.local`, `supabase/functions/.env`, `google-services.json`, or service account keys. Never put `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_SECRET_KEY`, or `REPLICATE_API_TOKEN` in client bundles or APKs.

## AI Image Enhancer Controls (Admin-Only)
- Magic-byte sniffing (PNG, JPEG, WebP) — declared MIME types are ignored.
- Strict size (10 MB source / 30 MB result) and dimension bounds.
- Private Storage bucket (`admin-image-jobs`) with zero client policies and 300-second signed URLs.
- Per-admin quotas: 20 jobs/hour, 5 unfinished jobs.
- Retention window (default 24h, max 7d) enforced by hourly `pg_cron` storage sweep.
- Audit log records action/result/target ID only — never image data.

## Threat Matrix
| Threat | Mitigation |
|---|---|
| Cross-user data access (IDOR) | Postgres RLS + RPC ownership checks + UUID device binding |
| Self-promotion to admin | `private.user_roles` sealed from all API roles; no client write grants |
| Premium user accessing admin tools | Entitlements table is completely decoupled from `private.user_roles` |
| Extending item expiry via device clock | Server clamps future `captured_at` to `now()`; `CHECK` + immutability trigger |
| Stolen/lost device | `revoke_device()` sets `revoked_at`, immediately blocking all sync RPCs |
| Previous user leak on shared phone | Full Room + DataStore user-scoped wipe on sign-out / account switch |
| Malicious image upload | Magic-byte validation, dimension caps, private bucket, server-only processing |
