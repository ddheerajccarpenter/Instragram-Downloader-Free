// Slip — verified payment webhook receiver.
//
// Providers:
//   - generic: signed JSON contract documented in docs/API.md. Signature header:
//       x-slip-signature: t=<unix seconds>,v1=<hex hmac_sha256(secret, "<t>.<raw body>")>
//   - stripe: Stripe-Signature verification (t=..., v1=...). Narrows accepted
//     events to checkout.session.completed (grant) and
//     customer.subscription.deleted (revoke) using metadata + optional
//     STRIPE_PRICE_FEATURES map. Requires credentials and live verification
//     before production use; no prices or plans are hardcoded here.
//
// No event payloads are stored. The database records a hash + event id for
// idempotency, then applies the entitlement change atomically via
// public.service_apply_entitlement_event (service_role only).

import {
  HttpError,
  env,
  errorResponse,
  handleFunctionError,
  hmacSha256Hex,
  jsonResponse,
  originAllowed,
  preflightResponse,
  readLimitedText,
  sha256Hex,
  timingSafeEqual,
} from "../_shared/http.ts";
import { isValidFirebaseUid } from "../_shared/firebase.ts";
import { rpc } from "../_shared/supa.ts";

const MAX_BODY_BYTES = 64 * 1024;
const MAX_CLOCK_SKEW_SECONDS = 300;

type Action = "grant" | "expire" | "revoke";
type Source = "purchase" | "grant" | "promotion";

type NormalizedEvent = {
  provider: string;
  eventId: string;
  eventType: string;
  action: Action;
  userId: string;
  featureKey: string;
  purchaseRef: string | null;
  validUntil: string | null;
  source: Source;
};

type NormalizeResult =
  | { ok: true; value: NormalizedEvent }
  | { ok: false; error: string };

function parseSignature(header: string): { timestamp: number | null; v1: string[] } {
  let timestamp: number | null = null;
  const v1: string[] = [];
  for (const part of header.split(",")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const value = part.slice(idx + 1).trim();
    if (key === "t") {
      const parsed = Number(value);
      if (Number.isFinite(parsed) && Number.isInteger(parsed) && parsed > 0) {
        timestamp = parsed;
      }
    } else if (key === "v1" && /^[0-9a-f]{64}$/i.test(value)) {
      v1.push(value.toLowerCase());
    }
  }
  return { timestamp, v1 };
}

async function verifySignature(
  secret: string,
  header: string | null,
  rawBody: string,
): Promise<boolean> {
  if (!secret || !header) return false;
  const { timestamp, v1 } = parseSignature(header);
  if (timestamp === null || v1.length === 0) return false;
  const nowSeconds = Math.floor(Date.now() / 1000);
  if (Math.abs(nowSeconds - timestamp) > MAX_CLOCK_SKEW_SECONDS) return false;
  const expected = await hmacSha256Hex(secret, `${timestamp}.${rawBody}`);
  return v1.some((candidate) => timingSafeEqual(candidate, expected));
}

function normalizeEvent(input: Record<string, unknown>, provider: string): NormalizeResult {
  const eventId = typeof input.event_id === "string" ? input.event_id.trim() : "";
  if (eventId.length < 1 || eventId.length > 200) {
    return { ok: false, error: "invalid_event_id" };
  }
  const eventType = typeof input.event_type === "string" ? input.event_type.trim() : "";
  if (eventType.length < 1 || eventType.length > 60) {
    return { ok: false, error: "invalid_event_type" };
  }
  const action = input.action;
  if (action !== "grant" && action !== "expire" && action !== "revoke") {
    return { ok: false, error: "invalid_action" };
  }
  if (!isValidFirebaseUid(input.user_id)) return { ok: false, error: "invalid_user_id" };
  const featureKey = typeof input.feature_key === "string" ? input.feature_key.trim() : "";
  if (!/^[a-z][a-z0-9_]{2,49}$/.test(featureKey)) {
    return { ok: false, error: "invalid_feature_key" };
  }

  let purchaseRef: string | null = null;
  if (input.purchase_ref !== null && input.purchase_ref !== undefined) {
    if (typeof input.purchase_ref !== "string") {
      return { ok: false, error: "invalid_purchase_ref" };
    }
    const trimmed = input.purchase_ref.trim();
    if (trimmed.length > 200) return { ok: false, error: "invalid_purchase_ref" };
    purchaseRef = trimmed.length > 0 ? trimmed : null;
  }

  const sourceRaw = input.source ?? "purchase";
  if (sourceRaw !== "purchase" && sourceRaw !== "grant" && sourceRaw !== "promotion") {
    return { ok: false, error: "invalid_source" };
  }
  const source = sourceRaw as Source;

  let validUntil: string | null = null;
  if (input.valid_until !== null && input.valid_until !== undefined) {
    if (typeof input.valid_until !== "string") {
      return { ok: false, error: "invalid_valid_until" };
    }
    const parsed = Date.parse(input.valid_until);
    if (!Number.isFinite(parsed)) return { ok: false, error: "invalid_valid_until" };
    validUntil = new Date(parsed).toISOString();
  }

  if ((action === "grant" && source === "purchase" && !purchaseRef) ||
    ((action === "revoke" || action === "expire") && !purchaseRef)) {
    return { ok: false, error: "missing_purchase_ref" };
  }

  return {
    ok: true,
    value: {
      provider,
      eventId,
      eventType,
      action,
      userId: input.user_id,
      featureKey,
      purchaseRef,
      validUntil,
      source,
    },
  };
}

function parsePriceMap(): Record<string, string> {
  try {
    const raw = env("STRIPE_PRICE_FEATURES", "{}");
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      const out: Record<string, string> = {};
      for (const [key, value] of Object.entries(parsed)) {
        if (typeof value === "string" && /^[a-z][a-z0-9_]{2,49}$/.test(value)) {
          out[key] = value;
        }
      }
      return out;
    }
  } catch {
    // Ignore malformed configuration; treated as empty map.
  }
  return {};
}

function mapStripeEvent(
  event: Record<string, unknown>,
): { normalized: NormalizeResult | null } {
  const type = typeof event.type === "string" ? event.type : "";
  const data = event.data;
  if (!data || typeof data !== "object") return { normalized: null };
  const obj = (data as Record<string, unknown>).object;
  if (!obj || typeof obj !== "object") return { normalized: null };
  const object = obj as Record<string, unknown>;
  const metadataRaw = object.metadata;
  const metadata = metadataRaw && typeof metadataRaw === "object" && !Array.isArray(metadataRaw)
    ? (metadataRaw as Record<string, unknown>)
    : {};

  if (type === "checkout.session.completed") {
    const userId = metadata.user_id ?? object.client_reference_id;
    let featureKey = typeof metadata.feature_key === "string" ? metadata.feature_key : "";
    if (!featureKey) {
      const priceMap = parsePriceMap();
      const items = object.items as { data?: Array<{ price?: { id?: string } }> } | undefined;
      const priceId = typeof metadata.price_id === "string"
        ? metadata.price_id
        : (items?.data?.[0]?.price?.id ?? "");
      if (priceId && priceMap[priceId]) featureKey = priceMap[priceId];
    }
    const purchaseRef =
      typeof object.subscription === "string" && object.subscription.length > 0
        ? object.subscription
        : typeof object.payment_intent === "string" && object.payment_intent.length > 0
        ? object.payment_intent
        : typeof object.id === "string"
        ? object.id
        : "";
    return {
      normalized: normalizeEvent(
        {
          event_id: event.id,
          event_type: type,
          action: "grant",
          user_id: userId,
          feature_key: featureKey,
          purchase_ref: purchaseRef,
          valid_until: metadata.valid_until ?? null,
          source: metadata.source ?? "purchase",
        },
        "stripe",
      ),
    };
  }

  if (type === "customer.subscription.deleted") {
    return {
      normalized: normalizeEvent(
        {
          event_id: event.id,
          event_type: type,
          action: "revoke",
          user_id: metadata.user_id,
          feature_key: metadata.feature_key,
          purchase_ref: object.id,
        },
        "stripe",
      ),
    };
  }

  return { normalized: null };
}

Deno.serve(async (req: Request): Promise<Response> => {
  const origin = req.headers.get("origin");
  if (req.method === "OPTIONS") return preflightResponse(req);
  // Browsers never call this endpoint; reject cross-origin browser requests.
  if (origin && !originAllowed(origin)) {
    return errorResponse(403, "origin_not_allowed", origin);
  }
  if (req.method !== "POST") return errorResponse(405, "method_not_allowed", origin);

  try {
    const provider = env("PAYMENT_WEBHOOK_PROVIDER", "generic").trim().toLowerCase();
    if (provider !== "generic" && provider !== "stripe") {
      throw new HttpError(503, "payments_not_configured");
    }

    const secret = provider === "stripe"
      ? env("STRIPE_WEBHOOK_SECRET")
      : env("PAYMENT_WEBHOOK_SECRET");
    if (!secret) throw new HttpError(503, "payments_not_configured");

    const rawBody = await readLimitedText(req, MAX_BODY_BYTES);
    const signatureHeader = provider === "stripe"
      ? req.headers.get("stripe-signature")
      : req.headers.get("x-slip-signature");
    const valid = await verifySignature(secret, signatureHeader, rawBody);
    if (!valid) throw new HttpError(401, "invalid_signature");

    let event: Record<string, unknown>;
    try {
      const parsed = JSON.parse(rawBody);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        throw new Error("not object");
      }
      event = parsed as Record<string, unknown>;
    } catch {
      throw new HttpError(400, "invalid_json");
    }

    let normalized: NormalizeResult;
    if (provider === "stripe") {
      const mapped = mapStripeEvent(event);
      if (mapped.normalized === null) {
        // Acknowledge events this integration does not handle so the provider
        // does not retry them indefinitely.
        return jsonResponse({ ok: true, ignored: true, reason: "unsupported_event" }, { origin });
      }
      normalized = mapped.normalized;
    } else {
      normalized = normalizeEvent(event, "generic");
    }

    if (!normalized.ok) {
      return jsonResponse({ ok: false, error: normalized.error }, { status: 422, origin });
    }
    const ev = normalized.value;
    const payloadHash = await sha256Hex(rawBody);

    const result = await rpc("service_apply_entitlement_event", {
      p_provider: ev.provider,
      p_event_id: ev.eventId,
      p_event_type: ev.eventType,
      p_payload_hash: payloadHash,
      p_user_id: ev.userId,
      p_feature_key: ev.featureKey,
      p_action: ev.action,
      p_valid_until: ev.validUntil,
      p_purchase_ref: ev.purchaseRef,
      p_source: ev.source,
    });

    if (!result?.ok) {
      const code = typeof result?.error === "string" ? result.error : "event_rejected";
      return jsonResponse({ ok: false, error: code }, { status: 422, origin });
    }

    return jsonResponse(
      {
        ok: true,
        duplicate: Boolean(result.duplicate),
        applied: !result.duplicate,
        affected: result.affected ?? 0,
      },
      { origin },
    );
  } catch (error) {
    return handleFunctionError(error, origin, "payment-webhook");
  }
});
