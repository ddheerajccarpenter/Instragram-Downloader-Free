// Shared Supabase database access helpers.
// - Authentication is handled by Firebase Auth (verified via ./firebase.ts).
// - All service-role calls stay inside Edge Functions; keys never reach clients.
// - Admin calls are re-verified in Postgres (role + MFA verification flag).

import { HttpError, env, timingSafeEqual } from "./http.ts";
import { verifyFirebaseIdToken } from "./firebase.ts";

export type SupaConfig = {
  url: string;
  publicUrl: string;
  serviceKey: string;
  anonKey: string;
};

export function supaConfig(): SupaConfig {
  const url = env("SUPABASE_URL").replace(/\/+$/, "");
  const serviceKey =
    env("SUPABASE_SERVICE_ROLE_KEY") || env("SUPABASE_SECRET_KEY");
  const anonKey = env("SUPABASE_ANON_KEY") || env("SUPABASE_PUBLISHABLE_KEY");
  if (!url || !serviceKey) {
    throw new HttpError(500, "server_misconfigured");
  }
  return {
    url,
    publicUrl: (env("PUBLIC_SUPABASE_URL") || url).replace(/\/+$/, ""),
    serviceKey,
    anonKey,
  };
}

/** Call a PostgREST RPC using the service role. */
export async function rpc(
  name: string,
  args: Record<string, unknown>,
): Promise<any> {
  const { url, serviceKey } = supaConfig();
  const res = await fetch(`${url}/rest/v1/rpc/${encodeURIComponent(name)}`, {
    method: "POST",
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify(args),
  });
  const text = await res.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }
  if (!res.ok) {
    // Do not surface database details to callers or logs.
    console.error(`rpc ${name}: http_${res.status}`);
    throw new HttpError(502, "database_error");
  }
  return data;
}

export function bearerToken(req: Request): string | null {
  const header = req.headers.get("authorization") ?? "";
  const match = header.match(/^Bearer\s+(\S+)$/i);
  return match ? match[1] : null;
}

export type AdminContext = {
  userId: string;
  mfaVerified: boolean;
  secondFactor: string | null;
  token: string;
  aal: "aal1" | "aal2";
};

function denialAction(action: string): string {
  const cleaned = action.replace(/[^a-z0-9_]/g, "_").slice(0, 40);
  return /^[a-z0-9_]{1,40}$/.test(cleaned)
    ? `admin.${cleaned}.denied`
    : "admin.access_denied";
}

async function logDenied(userId: string, action: string): Promise<void> {
  await rpc("service_admin_audit_denied", {
    p_actor_id: userId,
    p_action: denialAction(action),
  });
}

/**
 * Verify the caller is an administrator authenticated with Firebase Auth.
 *
 * 1. The Firebase ID token is cryptographically verified (RS256 via Google JWKS,
 *    issuer, audience, expiry, auth_time, and non-empty `sub`).
 * 2. By default (FIREBASE_REQUIRE_MFA !== "false"), the token must carry
 *    `firebase.sign_in_second_factor` indicating completed MFA.
 * 3. Postgres confirms the user currently holds the `admin` role in
 *    `private.user_roles`. Non-admin / missing-MFA attempts are audited.
 */
export async function verifyAdmin(
  req: Request,
  action: string,
): Promise<AdminContext> {
  const token = bearerToken(req);
  if (!token) throw new HttpError(401, "missing_token");

  const user = await verifyFirebaseIdToken(token);
  const requireMfa = env("FIREBASE_REQUIRE_MFA", "true").trim().toLowerCase() !== "false";
  const mfaOk = !requireMfa || user.mfaVerified;

  if (!mfaOk) {
    await logDenied(user.uid, action).catch(() => {});
    throw new HttpError(403, "mfa_required");
  }

  const check = await rpc("admin_verify_context", {
    p_admin_id: user.uid,
    p_mfa_verified: mfaOk,
  });
  if (!check?.ok) {
    await logDenied(user.uid, action).catch(() => {});
    throw new HttpError(403, "forbidden");
  }

  return {
    userId: user.uid,
    mfaVerified: mfaOk,
    secondFactor: user.secondFactor,
    token,
    aal: user.mfaVerified ? "aal2" : "aal1",
  };
}

/** Validate a shared secret sent by pg_cron (sweep action only). */
export function requireCronSecret(req: Request): void {
  const expected = env("CRON_SECRET");
  if (!expected) throw new HttpError(503, "sweep_not_configured");
  const provided = req.headers.get("x-cron-secret") ?? "";
  if (!provided || !timingSafeEqual(provided, expected)) {
    throw new HttpError(401, "invalid_cron_secret");
  }
}
