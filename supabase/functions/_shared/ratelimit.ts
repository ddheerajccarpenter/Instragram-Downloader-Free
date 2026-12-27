// Durable server-side rate limiting helper backed by PostgreSQL (`private.instavault_rate_limits`).
// Protects every Edge Function against abuse across anonymous/IP, authenticated, and admin callers.

import { HttpError, jsonResponse, sha256Hex } from "./http.ts";
import { restHeaders } from "./instavault.ts";
import { supaConfig } from "./supa.ts";

export type RateLimitResult = {
  allowed: boolean;
  limit: number;
  remaining: number;
  retry_after_seconds: number;
};

export function clientIp(req: Request): string {
  const cf = req.headers.get("cf-connecting-ip")?.trim();
  if (cf) return cf;
  const xff = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  if (xff) return xff;
  return "unknown";
}

async function consumeBucket(
  bucketKey: string,
  limit: number,
  windowSeconds: number,
): Promise<RateLimitResult> {
  const { url, serviceKey } = supaConfig();
  const res = await fetch(`${url}/rest/v1/rpc/instavault_consume_rate_limit`, {
    method: "POST",
    headers: restHeaders(serviceKey),
    body: JSON.stringify({
      p_bucket_key: bucketKey,
      p_limit: limit,
      p_window_seconds: windowSeconds,
    }),
  });
  if (!res.ok) {
    console.error(`rate limit check failed: http_${res.status}`);
    // Fail closed with 503 if the limiter itself is unreachable on sensitive endpoints.
    throw new HttpError(503, "rate_limit_unavailable");
  }
  const data = (await res.json().catch(() => null)) as RateLimitResult | null;
  if (!data || typeof data.allowed !== "boolean") {
    throw new HttpError(503, "rate_limit_unavailable");
  }
  return data;
}

export async function enforceRateLimit(params: {
  scope: string;
  key: string;
  limit: number;
  windowSeconds: number;
  origin: string | null;
}): Promise<Response | null> {
  const hashedKey = (await sha256Hex(params.key)).slice(0, 24);
  const result = await consumeBucket(
    `${params.scope}:${hashedKey}`,
    params.limit,
    params.windowSeconds,
  );
  if (result.allowed) return null;

  return jsonResponse(
    {
      ok: false,
      error: "rate_limited",
      retry_after_seconds: result.retry_after_seconds,
      message: `Too many requests. Please wait ${result.retry_after_seconds} seconds and try again.`,
    },
    {
      status: 429,
      origin: params.origin,
      headers: {
        "Retry-After": String(result.retry_after_seconds),
        "X-RateLimit-Limit": String(result.limit),
        "X-RateLimit-Remaining": "0",
      },
    },
  );
}
