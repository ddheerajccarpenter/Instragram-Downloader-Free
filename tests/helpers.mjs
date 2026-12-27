// Shared helpers for backend / API tests against the local Supabase stack.
// These run only on 127.0.0.1 with local keys; never point them at production.

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import pg from "pg";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function parseEnvFile(filePath) {
  const out = {};
  if (!fs.existsSync(filePath)) return out;
  for (const line of fs.readFileSync(filePath, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (!m) continue;
    let value = m[2];
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    out[m[1]] = value;
  }
  return out;
}

export const env = {
  ...parseEnvFile(path.join(ROOT, ".env.local")),
  ...parseEnvFile(path.join(ROOT, "supabase/functions/.env")),
  ...process.env,
};

export const BASE = String(env.SUPABASE_URL).replace(/\/+$/, "");
export const PUBLISHABLE = env.SUPABASE_PUBLISHABLE_KEY;
export const SERVICE = env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SECRET_KEY;
export const FIREBASE_WEB_API_KEY =
  env.FIREBASE_WEB_API_KEY || env.NEXT_PUBLIC_FIREBASE_API_KEY || "";
export const DB_URL =
  env.SUPABASE_DB_URL || "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
export const RUN_ID = crypto.randomBytes(3).toString("hex");
export const PASSWORD = "Test-Passw0rd!2026";

if (!BASE || !PUBLISHABLE || !SERVICE) {
  throw new Error("Missing local Supabase env. Run scripts/local-bootstrap.sh / check .env.local.");
}
if (!/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(BASE)) {
  throw new Error("Refusing to run destructive tests against a non-local Supabase URL.");
}

const pool = new pg.Pool({ connectionString: DB_URL, max: 4 });

export async function sql(text, params = []) {
  const result = await pool.query(text, params);
  return result.rows;
}

export async function closePool() {
  await pool.end();
}

export function makeClient(key = PUBLISHABLE, accessToken = null) {
  const options = accessToken
    ? { accessToken: async () => accessToken }
    : {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
          detectSessionInUrl: false,
        },
      };
  return createClient(BASE, key, options);
}

/** Create a Supabase client authenticated with a Firebase ID token. */
export function makeFirebaseClient(idToken) {
  return makeClient(PUBLISHABLE, idToken);
}

export function serviceClient() {
  return makeClient(SERVICE);
}

export async function http(url, options = {}) {
  const { method = "GET", token, headers = {}, body } = options;
  const finalHeaders = { apikey: PUBLISHABLE, ...headers };
  if (token) finalHeaders.Authorization = `Bearer ${token}`;
  const res = await fetch(url, { method, headers: finalHeaders, body });
  const text = await res.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }
  return { status: res.status, data, text, headers: res.headers };
}

let emailCounter = 0;
export function uniqueEmail(prefix = "user") {
  emailCounter += 1;
  return `test_${RUN_ID}_${Date.now().toString(36)}_${emailCounter}_${prefix}@example.test`;
}

export function decodeJwt(token) {
  const parts = String(token).split(".");
  if (parts.length !== 3) throw new Error("not a jwt");
  return JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
}

function requireFirebaseApiKey() {
  if (!FIREBASE_WEB_API_KEY) {
    throw new Error(
      "Missing FIREBASE_WEB_API_KEY (or NEXT_PUBLIC_FIREBASE_API_KEY) for Firebase Auth tests.",
    );
  }
  return FIREBASE_WEB_API_KEY;
}

export async function createUser({ prefix = "user", password = PASSWORD } = {}) {
  const apiKey = requireFirebaseApiKey();
  const email = uniqueEmail(prefix);
  const res = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${encodeURIComponent(apiKey)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password, returnSecureToken: true }),
    },
  );
  const data = await res.json();
  if (!res.ok || !data.idToken) {
    throw new Error(`Firebase createUser failed: ${data.error?.message ?? res.status}`);
  }
  return {
    id: data.localId,
    email,
    password,
    client: makeFirebaseClient(data.idToken),
    token: data.idToken,
    refreshToken: data.refreshToken,
  };
}

export async function signIn(email, password) {
  const apiKey = requireFirebaseApiKey();
  const res = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(apiKey)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password, returnSecureToken: true }),
    },
  );
  const data = await res.json();
  if (!res.ok || !data.idToken) {
    throw new Error(`Firebase signIn failed: ${data.error?.message ?? res.status}`);
  }
  return {
    client: makeFirebaseClient(data.idToken),
    token: data.idToken,
    refreshToken: data.refreshToken,
  };
}

export async function signInWithClient(email, password) {
  return signIn(email, password);
}

// --- TOTP / MFA ------------------------------------------------------------

const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

function base32Decode(input) {
  let bits = 0;
  let value = 0;
  const out = [];
  for (const char of input.toUpperCase().replace(/=+$/, "")) {
    const index = B32.indexOf(char);
    if (index === -1) continue;
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

export function totpCode(secret, now = Date.now(), stepSeconds = 30, digits = 6) {
  const counter = BigInt(Math.floor(now / 1000 / stepSeconds));
  const buffer = Buffer.alloc(8);
  buffer.writeBigUInt64BE(counter, 0);
  const hmac = crypto.createHmac("sha1", base32Decode(secret)).update(buffer).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code = (hmac.readUInt32BE(offset) & 0x7fffffff) % 10 ** digits;
  return String(code).padStart(digits, "0");
}

/**
 * MFA enrollment/verification is managed by Firebase Auth (Identity Platform).
 * Enroll TOTP/SMS second factors via the Firebase client SDK or Admin SDK.
 */
export async function enrollAndVerifyTotp() {
  throw new Error(
    "enrollAndVerifyTotp must be performed via Firebase Auth MFA (Supabase /auth/v1/factors is no longer used).",
  );
}

export async function promoteAdmin(userId) {
  await sql(
    `insert into public.profiles (id) values ($1) on conflict (id) do nothing`,
    [userId],
  );
  await sql(
    `insert into private.user_roles (user_id, role) values ($1, 'admin')
     on conflict (user_id) do update set role = 'admin'`,
    [userId],
  );
}

export async function demoteAdmin(userId) {
  await sql(`delete from private.user_roles where user_id = $1`, [userId]);
}

// --- Edge Function helpers -------------------------------------------------

export async function callFunction(name, action, options = {}) {
  const { token, body, method = "POST", headers = {} } = options;
  const query = action ? `?action=${encodeURIComponent(action)}` : "";
  const url = `${BASE}/functions/v1/${name}${query}`;
  const finalHeaders = { apikey: PUBLISHABLE, ...headers };
  if (token) finalHeaders.Authorization = `Bearer ${token}`;
  let payload = body;
  if (
    body !== undefined &&
    body !== null &&
    !(body instanceof FormData) &&
    !(body instanceof Uint8Array) &&
    typeof body !== "string"
  ) {
    finalHeaders["Content-Type"] = "application/json";
    payload = JSON.stringify(body);
  }
  const res = await fetch(url, { method, headers: finalHeaders, body: payload });
  const text = await res.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }
  return { status: res.status, data, text };
}

export async function serviceRpc(name, args = {}) {
  return http(`${BASE}/rest/v1/rpc/${name}`, {
    method: "POST",
    token: SERVICE,
    headers: { apikey: SERVICE, "Content-Type": "application/json" },
    body: JSON.stringify(args),
  });
}

export async function storageDeletePaths(paths) {
  if (!paths.length) return;
  await fetch(`${BASE}/storage/v1/object/admin-image-jobs`, {
    method: "DELETE",
    headers: {
      apikey: SERVICE,
      Authorization: `Bearer ${SERVICE}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ prefixes: paths }),
  });
}

/** Delete a test user and any stored image files that belong to them. */
export async function purgeUser(userId) {
  if (!userId) return;
  try {
    const rows = await sql(
      `select source_path, result_path from private.ai_image_jobs
        where admin_id = $1 and files_purged = false`,
      [userId],
    );
    const paths = rows.flatMap((row) => [row.source_path, row.result_path]).filter(Boolean);
    await storageDeletePaths(paths);
  } catch {
    // Best effort cleanup.
  }
  await sql(`delete from public.profiles where id = $1`, [userId]);
}

export function signGenericWebhook({ rawBody, secret, timestamp = Math.floor(Date.now() / 1000) }) {
  const signature = crypto
    .createHmac("sha256", secret)
    .update(`${timestamp}.${rawBody}`)
    .digest("hex");
  return `t=${timestamp},v1=${signature}`;
}

export async function callPaymentWebhook(rawBody, signature, extraHeaders = {}) {
  return http(`${BASE}/functions/v1/payment-webhook`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(signature ? { "x-slip-signature": signature } : {}),
      ...extraHeaders,
    },
    body: rawBody,
  });
}

export async function setFeatureAvailability(featureKey, availability) {
  await sql(`update private.feature_catalog set availability = $2 where feature_key = $1`, [
    featureKey,
    availability,
  ]);
}

export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
