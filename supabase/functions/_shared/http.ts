// Shared HTTP helpers for InstaVault Edge Functions.

export class HttpError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string) {
    super(code);
    this.name = "HttpError";
    this.status = status;
    this.code = code;
  }
}

export function env(name: string, fallback = ""): string {
  return Deno.env.get(name) ?? fallback;
}

export function allowedOrigins(): string[] {
  return env("ALLOWED_ORIGINS")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
}

export function originAllowed(origin: string | null): boolean {
  // Non-browser callers (cron, server-to-server webhooks) send no Origin header.
  if (!origin) return true;
  return allowedOrigins().includes(origin);
}

export function baseHeaders(
  origin: string | null,
  extra: Record<string, string> = {},
): Headers {
  const headers = new Headers({
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    ...extra,
  });
  if (origin && originAllowed(origin)) {
    headers.set("Access-Control-Allow-Origin", origin);
    headers.set("Vary", "Origin");
    headers.set(
      "Access-Control-Allow-Headers",
      "authorization, x-client-info, apikey, content-type, x-cron-secret",
    );
    headers.set("Access-Control-Allow-Methods", "POST, OPTIONS");
  }
  return headers;
}

export function jsonResponse(
  body: unknown,
  options: {
    status?: number;
    origin?: string | null;
    headers?: Record<string, string>;
  } = {},
): Response {
  const headers = baseHeaders(options.origin ?? null, {
    "Content-Type": "application/json; charset=utf-8",
    ...(options.headers ?? {}),
  });
  return new Response(JSON.stringify(body), {
    status: options.status ?? 200,
    headers,
  });
}

export function errorResponse(
  status: number,
  code: string,
  origin: string | null,
): Response {
  return jsonResponse({ ok: false, error: code }, { status, origin });
}

export function preflightResponse(req: Request): Response {
  const origin = req.headers.get("origin");
  if (!originAllowed(origin)) {
    return new Response(null, { status: 403 });
  }
  const headers = baseHeaders(origin);
  headers.set("Access-Control-Max-Age", "600");
  return new Response(null, { status: 204, headers });
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_RE.test(value);
}

export function isSafeCode(value: unknown, maxLength = 40): value is string {
  return (
    typeof value === "string" &&
    value.length >= 1 &&
    value.length <= maxLength &&
    /^[a-z0-9_.]+$/.test(value)
  );
}

export function timingSafeEqual(a: string, b: string): boolean {
  const encoder = new TextEncoder();
  const left = encoder.encode(a);
  const right = encoder.encode(b);
  if (left.length !== right.length) return false;
  let diff = 0;
  for (let i = 0; i < left.length; i++) diff |= left[i] ^ right[i];
  return diff === 0;
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function toBytes(message: string | Uint8Array): Uint8Array<ArrayBuffer> {
  if (typeof message === "string") {
    return new TextEncoder().encode(message) as Uint8Array<ArrayBuffer>;
  }
  const copy = new Uint8Array(new ArrayBuffer(message.byteLength));
  copy.set(message);
  return copy;
}

export async function hmacSha256Hex(
  secret: string,
  message: string | Uint8Array,
): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, toBytes(message));
  return toHex(new Uint8Array(signature));
}

export async function sha256Hex(message: string | Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", toBytes(message));
  return toHex(new Uint8Array(digest));
}

export async function readLimitedText(
  req: Request,
  maxBytes: number,
): Promise<string> {
  const contentLength = req.headers.get("content-length");
  if (contentLength && Number(contentLength) > maxBytes) {
    throw new HttpError(413, "payload_too_large");
  }
  const text = await req.text();
  if (new TextEncoder().encode(text).byteLength > maxBytes) {
    throw new HttpError(413, "payload_too_large");
  }
  return text;
}

export async function readJsonObject(
  req: Request,
  maxBytes = 16384,
): Promise<Record<string, unknown>> {
  const text = await readLimitedText(req, maxBytes);
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new HttpError(400, "invalid_json");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new HttpError(400, "invalid_json");
  }
  return parsed as Record<string, unknown>;
}

export function handleFunctionError(
  error: unknown,
  origin: string | null,
  scope: string,
): Response {
  if (error instanceof HttpError) {
    return errorResponse(error.status, error.code, origin);
  }
  // Never return exception messages or stack traces to clients.
  console.error(`${scope}: internal_error`);
  return errorResponse(500, "internal_error", origin);
}
