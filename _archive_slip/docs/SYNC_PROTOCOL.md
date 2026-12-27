# SYNC_PROTOCOL.md — Two-Way Synchronization Protocol

## Core Invariants
1. **Local-first on Android:** Eligible content is persisted to Room with `sync_state = 'pending'` before any network call.
2. **Idempotent writes:** Clients generate stable UUIDv4 item IDs. Re-pushing the same ID returns `status: "existing"` without modifying `expires_at` or `received_at`.
3. **Content deduplication:** Identical live content hashes (`sha256(content)`) return `status: "deduplicated"` pointing to the canonical existing row — expiry is never extended.
4. **Immutable 15-day expiry:** `expires_at = captured_at + 15 days`. Future `captured_at` clocks are clamped to server `now()`; items captured more than 15 days ago are rejected (`reason: "expired"`).
5. **Sensitive blocking:** Both client and server reject likely sensitive content (`reason: "sensitive_blocked"`). Rejected items are marked locally and never retried.
6. **No silent overwrite:** Pulled items are saved to Room and surfaced in the UI; the Android system clipboard is only updated when the user explicitly taps **Copy**.
7. **Truncation-safe reconciliation:** When `pull_clipboard_items` returns `complete: false`, clients MUST NOT delete local synced items absent from the snapshot.

## Android → Website
1. Capture via foreground `ClipboardManager` (checking `EXTRA_IS_SENSITIVE`), Share Sheet (`ACTION_SEND`), or manual input.
2. Save locally in Room (`sync_state = pending` if signed in and sync is not paused; `local_only` for Guest mode).
3. `SyncWorker` (WorkManager, `NetworkType.CONNECTED`, exponential backoff) batches up to 100 non-expired pending items into `push_clipboard_items(p_device_id, p_items)`.
4. Handle per-item result: `synced`/`existing`/`deduplicated` → update Room row to canonical server timestamps and `sync_state = synced`; `rejected` → mark local row `rejected` (never retry).
5. Postgres emits Realtime CDC event on `public.clipboard_items`; web client refreshes/merges into TanStack Query cache.

## Website → Android
1. User creates/sends an item via the web dashboard (`push_clipboard_items(webDeviceId, [item])`).
2. Item is stored and broadcast to other open web tabs via Supabase Realtime.
3. Optional FCM silent wakeup notifies Android to enqueue an immediate `SyncWorker` run (FCM never carries clipboard text and is not relied on for guaranteed delivery).
4. Android calls `pull_clipboard_items(androidDeviceId, 1000)` on app open, manual refresh, WorkManager periodic sync, or reconnection; merges canonical live items and purges expired local items.

## Loop Prevention & Conflict Resolution
- Stable UUID `id` + `device_id` origin tracking prevents re-uploading pulled items.
- Items are immutable; conflicts only occur on deletion vs offline upload (deleted rows simply disappear on next complete pull snapshot).
- On device revocation (`error: "device_revoked"`), the client halts sync and prompts the user to re-authenticate or re-register.
