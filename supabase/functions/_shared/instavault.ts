// Shared helpers for InstaVault Supabase Edge Functions.
import { HttpError, env } from "./http.ts";
import { verifyFirebaseIdToken, type VerifiedFirebaseUser } from "./firebase.ts";

/**
 * Enforce optional `INSTAVAULT_ALLOWED_EMAILS` CSV allowlist for private
 * personal deployments. When unset, any authenticated Firebase user is allowed
 * and isolated strictly to their own UID.
 */
export function assertAllowedEmail(user: VerifiedFirebaseUser): void {
  const raw = env("INSTAVAULT_ALLOWED_EMAILS").trim();
  if (!raw) return;
  const allowed = raw
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  if (allowed.length === 0) return;

  const email = (user.email ?? "").trim().toLowerCase();
  if (!email || !user.emailVerified || !allowed.includes(email)) {
    throw new HttpError(403, "account_not_allowlisted");
  }
}

export async function requireInstaVaultUser(req: Request): Promise<VerifiedFirebaseUser> {
  const header = req.headers.get("authorization") ?? "";
  const match = header.match(/^Bearer\s+(\S+)$/i);
  const token = match ? match[1] : null;
  if (!token) throw new HttpError(401, "missing_token");
  const user = await verifyFirebaseIdToken(token);
  assertAllowedEmail(user);
  return user;
}

export function restHeaders(serviceKey: string, extra: Record<string, string> = {}): HeadersInit {
  return {
    apikey: serviceKey,
    Authorization: `Bearer ${serviceKey}`,
    "Content-Type": "application/json",
    Accept: "application/json",
    ...extra,
  };
}

/** Ensure a profile row exists for this Firebase UID. */
export async function ensureProfile(
  supaUrl: string,
  serviceKey: string,
  user: VerifiedFirebaseUser,
): Promise<void> {
  const res = await fetch(`${supaUrl}/rest/v1/instavault_profiles?on_conflict=id`, {
    method: "POST",
    headers: restHeaders(serviceKey, { Prefer: "resolution=ignore-duplicates" }),
    body: JSON.stringify({
      id: user.uid,
      email: user.email ?? null,
    }),
  });
  if (!res.ok) {
    console.error(`ensureProfile failed: http_${res.status}`);
    throw new HttpError(502, "database_error");
  }
}
