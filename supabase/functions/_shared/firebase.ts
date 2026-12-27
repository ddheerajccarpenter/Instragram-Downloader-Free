// Firebase Auth verification & optional account-deletion helpers for Edge Functions.
// Uses Web Crypto API only (zero external dependencies) to cryptographically
// verify Firebase ID tokens against Google's rotating public JWKS.

import { HttpError, env } from "./http.ts";

const FIREBASE_JWKS_URL =
  "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const IDENTITY_TOOLKIT_SCOPE = "https://www.googleapis.com/auth/identitytoolkit";
const CLOCK_SKEW_SECONDS = 60;

type JwkCache = {
  keys: Map<string, JsonWebKey>;
  fetchedAt: number;
  expiresAt: number;
};

let jwkCache: JwkCache | null = null;

export function isValidFirebaseUid(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length >= 1 &&
    value.length <= 128 &&
    !/[\s\x00-\x1f\x7f]/.test(value)
  );
}

function base64UrlToBytes(input: string): Uint8Array<ArrayBuffer> {
  const base64 = input.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
  const binary = atob(padded);
  const out = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function parseMaxAgeSeconds(cacheControl: string | null): number {
  if (!cacheControl) return 3600;
  const match = cacheControl.match(/max-age=(\d+)/i);
  const seconds = match ? Number.parseInt(match[1], 10) : 3600;
  if (!Number.isFinite(seconds)) return 3600;
  return Math.min(Math.max(seconds, 60), 86400);
}

async function fetchFirebaseJwks(force = false): Promise<Map<string, JsonWebKey>> {
  const now = Date.now();
  if (!force && jwkCache && now < jwkCache.expiresAt) {
    return jwkCache.keys;
  }
  if (force && jwkCache && now - jwkCache.fetchedAt < 60_000) {
    return jwkCache.keys;
  }

  const res = await fetch(FIREBASE_JWKS_URL, {
    headers: { Accept: "application/json" },
  });
  if (!res.ok) {
    console.error(`firebase jwks fetch failed: http_${res.status}`);
    throw new HttpError(503, "auth_provider_unavailable");
  }
  const body = await res.json().catch(() => null) as { keys?: Array<JsonWebKey & { kid?: string }> } | null;
  if (!body || !Array.isArray(body.keys)) {
    throw new HttpError(503, "auth_provider_unavailable");
  }
  const map = new Map<string, JsonWebKey>();
  for (const jwk of body.keys) {
    if (jwk && typeof jwk.kid === "string" && jwk.kty === "RSA") {
      map.set(jwk.kid, jwk);
    }
  }
  const ttlMs = parseMaxAgeSeconds(res.headers.get("cache-control")) * 1000;
  jwkCache = { keys: map, fetchedAt: now, expiresAt: now + ttlMs };
  return map;
}

export type VerifiedFirebaseUser = {
  uid: string;
  email?: string;
  emailVerified: boolean;
  role: string | null;
  secondFactor: string | null;
  mfaVerified: boolean;
  authTime: number;
  payload: Record<string, unknown>;
};

export function firebaseProjectId(): string {
  const projectId = env("FIREBASE_PROJECT_ID").trim();
  if (!projectId) {
    throw new HttpError(500, "firebase_not_configured");
  }
  return projectId;
}

/**
 * Cryptographically verify a Firebase Auth ID token (RS256) against Google's
 * public JWKS and validate all required claims per Firebase documentation.
 */
export async function verifyFirebaseIdToken(token: string): Promise<VerifiedFirebaseUser> {
  const projectId = firebaseProjectId();
  const parts = token.split(".");
  if (parts.length !== 3) throw new HttpError(401, "invalid_token");

  const [headerB64, payloadB64, sigB64] = parts;
  let header: Record<string, unknown>;
  let payload: Record<string, unknown>;
  let signature: Uint8Array<ArrayBuffer>;

  try {
    header = JSON.parse(new TextDecoder().decode(base64UrlToBytes(headerB64)));
    payload = JSON.parse(new TextDecoder().decode(base64UrlToBytes(payloadB64)));
    signature = base64UrlToBytes(sigB64);
  } catch {
    throw new HttpError(401, "invalid_token");
  }

  if (
    header.alg !== "RS256" ||
    typeof header.kid !== "string" ||
    header.kid.length === 0
  ) {
    throw new HttpError(401, "invalid_token");
  }

  let keys = await fetchFirebaseJwks(false);
  let jwk = keys.get(header.kid);
  if (!jwk) {
    keys = await fetchFirebaseJwks(true);
    jwk = keys.get(header.kid);
  }
  if (!jwk) throw new HttpError(401, "invalid_token");

  let valid = false;
  try {
    const key = await crypto.subtle.importKey(
      "jwk",
      jwk,
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false,
      ["verify"],
    );
    const signingInput = new TextEncoder().encode(`${headerB64}.${payloadB64}`);
    valid = await crypto.subtle.verify(
      { name: "RSASSA-PKCS1-v1_5" },
      key,
      signature,
      signingInput,
    );
  } catch {
    throw new HttpError(401, "invalid_token");
  }
  if (!valid) throw new HttpError(401, "invalid_token");

  const nowSeconds = Math.floor(Date.now() / 1000);
  const expectedIssuer = `https://securetoken.google.com/${projectId}`;

  if (payload.aud !== projectId) throw new HttpError(401, "invalid_token");
  if (payload.iss !== expectedIssuer) throw new HttpError(401, "invalid_token");
  if (!isValidFirebaseUid(payload.sub)) throw new HttpError(401, "invalid_token");

  const exp = payload.exp;
  const iat = payload.iat;
  const authTime = payload.auth_time;
  if (typeof exp !== "number" || !Number.isFinite(exp) || exp <= nowSeconds) {
    throw new HttpError(401, "token_expired");
  }
  if (
    typeof iat !== "number" ||
    !Number.isFinite(iat) ||
    iat > nowSeconds + CLOCK_SKEW_SECONDS
  ) {
    throw new HttpError(401, "invalid_token");
  }
  if (
    typeof authTime !== "number" ||
    !Number.isFinite(authTime) ||
    authTime > nowSeconds + CLOCK_SKEW_SECONDS
  ) {
    throw new HttpError(401, "invalid_token");
  }

  const firebaseClaim =
    payload.firebase && typeof payload.firebase === "object" && !Array.isArray(payload.firebase)
      ? (payload.firebase as Record<string, unknown>)
      : null;
  const rawSecondFactor = firebaseClaim?.sign_in_second_factor;
  const secondFactor =
    typeof rawSecondFactor === "string" && rawSecondFactor.trim().length > 0
      ? rawSecondFactor.trim()
      : null;

  return {
    uid: payload.sub,
    email: typeof payload.email === "string" ? payload.email : undefined,
    emailVerified: payload.email_verified === true,
    role: typeof payload.role === "string" ? payload.role : null,
    secondFactor,
    mfaVerified: secondFactor !== null,
    authTime,
    payload,
  };
}

function pemToDerBytes(pem: string): Uint8Array<ArrayBuffer> {
  const normalized = pem.replace(/\\n/g, "\n");
  const stripped = normalized
    .replace(/-----BEGIN [A-Z ]+-----/g, "")
    .replace(/-----END [A-Z ]+-----/g, "")
    .replace(/\s+/g, "");
  const binary = atob(stripped);
  const out = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

async function getGoogleAdminAccessToken(
  clientEmail: string,
  privateKeyPem: string,
): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const enc = new TextEncoder();
  const headerB64 = bytesToBase64Url(enc.encode(JSON.stringify({ alg: "RS256", typ: "JWT" })));
  const claimB64 = bytesToBase64Url(
    enc.encode(
      JSON.stringify({
        iss: clientEmail,
        scope: IDENTITY_TOOLKIT_SCOPE,
        aud: GOOGLE_TOKEN_URL,
        iat: now,
        exp: now + 3600,
      }),
    ),
  );
  const signingInput = `${headerB64}.${claimB64}`;
  const key = await crypto.subtle.importKey(
    "pkcs8",
    pemToDerBytes(privateKeyPem),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = new Uint8Array(
    await crypto.subtle.sign({ name: "RSASSA-PKCS1-v1_5" }, key, enc.encode(signingInput)),
  );
  const assertion = `${signingInput}.${bytesToBase64Url(sig)}`;

  const res = await fetch(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  });
  if (!res.ok) {
    console.error(`google oauth token failed: http_${res.status}`);
    throw new HttpError(502, "firebase_delete_failed");
  }
  const data = await res.json().catch(() => null) as { access_token?: string } | null;
  if (!data?.access_token) throw new HttpError(502, "firebase_delete_failed");
  return data.access_token;
}

/**
 * Delete a user from Firebase Auth if credentials are configured server-side.
 * Prefers service-account credentials; falls back to the caller's own ID token
 * with FIREBASE_WEB_API_KEY. Returns false when neither is configured so the
 * client can complete deletion via the Firebase Auth SDK.
 */
export async function deleteFirebaseUser(
  uid: string,
  idToken: string,
): Promise<boolean> {
  const clientEmail = env("FIREBASE_CLIENT_EMAIL").trim();
  const privateKey = env("FIREBASE_PRIVATE_KEY").trim();
  const projectId = env("FIREBASE_PROJECT_ID").trim();

  if (clientEmail && privateKey && projectId) {
    const accessToken = await getGoogleAdminAccessToken(clientEmail, privateKey);
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/accounts:delete`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ localId: uid }),
      },
    );
    if (res.ok) return true;
    const text = await res.text().catch(() => "");
    if (text.includes("USER_NOT_FOUND")) return true;
    console.error(`firebase admin delete failed: http_${res.status}`);
    throw new HttpError(502, "firebase_delete_failed");
  }

  const webApiKey = env("FIREBASE_WEB_API_KEY").trim();
  if (webApiKey) {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:delete?key=${encodeURIComponent(webApiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken }),
      },
    );
    if (res.ok) return true;
    const text = await res.text().catch(() => "");
    if (text.includes("USER_NOT_FOUND")) return true;
    console.error(`firebase client delete failed: http_${res.status}`);
    throw new HttpError(502, "firebase_delete_failed");
  }

  return false;
}
