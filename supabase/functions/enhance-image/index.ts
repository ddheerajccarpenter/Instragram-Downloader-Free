// InstaVault — OpenAI AI Image Enhancement Edge Function.
//
// Authorization (STRICT, server-side only):
//   - Requires valid Firebase ID token.
//   - Verifies `public.instavault_check_enhancer_access` using service_role:
//       * `private.instavault_admins` verified email (admin only), OR
//       * verified active paid entitlement (`ai_enhancer`) in
//         `public.instavault_entitlements` (for future Cashfree billing).
//   - Every other user receives HTTP 403 `forbidden`.
//
// Security:
//   - Reads `OPENAI_API_KEY` strictly server-side from Deno.env.
//   - Never exposes API keys or image bytes in logs or responses.
//   - Validates uploaded image by magic bytes (PNG/JPEG/WebP, max 10 MB).

import {
  HttpError,
  env,
  errorResponse,
  handleFunctionError,
  isUuid,
  jsonResponse,
  originAllowed,
  preflightResponse,
} from "../_shared/http.ts";
import { ensureProfile, requireInstaVaultUser, restHeaders } from "../_shared/instavault.ts";
import { MAX_SOURCE_BYTES, detectImage } from "../_shared/images.ts";
import { storageSign, storageUpload } from "../_shared/storage.ts";
import { supaConfig } from "../_shared/supa.ts";
import { clientIp, enforceRateLimit } from "../_shared/ratelimit.ts";

const DEFAULT_MODEL = "gpt-image-2";
const SIGNED_URL_TTL_SECONDS = 300;

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

function buildEnhancementPrompt(targetQuality: "high" | "medium"): string {
  return [
    targetQuality === "high"
      ? "Restore and upscale this image to maximum crisp high-resolution clarity while preserving exact original composition, colors, and layout."
      : "Enhance and sharpen this image to clean, crisp clarity while preserving exact original composition, colors, and layout.",
    "CRITICAL FOR EDUCATIONAL CONTENT: Do NOT alter, rewrite, fabricate, hallucinate, or distort any text, letters, numbers, labels, symbols, arrows, axes, diagrams, or chart data.",
    "Only reduce compression artifacts, improve edge sharpness, and clean background noise. Keep every single word, digit, and line faithful to the source image.",
  ].join(" ");
}

function pickSize(width: number | null, height: number | null): string {
  if (!width || !height || width <= 0 || height <= 0) return "auto";
  const ratio = width / height;
  if (ratio > 1.25) return "1536x1024";
  if (ratio < 0.8) return "1024x1536";
  return "1024x1024";
}

function safeFilename(input: string, fallbackExt: string): string {
  const cleaned = input
    .trim()
    .replace(/[^A-Za-z0-9._-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 140);
  if (!cleaned) return `enhanced.${fallbackExt}`;
  return cleaned;
}

Deno.serve(async (req: Request): Promise<Response> => {
  const origin = req.headers.get("origin");
  if (req.method === "OPTIONS") return preflightResponse(req);
  if (!originAllowed(origin)) return errorResponse(403, "origin_not_allowed", origin);
  if (req.method !== "POST") return errorResponse(405, "method_not_allowed", origin);

  try {
    const ipLimit = await enforceRateLimit({
      scope: "enhance-image:ip",
      key: clientIp(req),
      limit: 20,
      windowSeconds: 60,
      origin,
    });
    if (ipLimit) return ipLimit;

    const user = await requireInstaVaultUser(req);
    const uidLimit = await enforceRateLimit({
      scope: "enhance-image:uid",
      key: user.uid,
      limit: 6,
      windowSeconds: 60,
      origin,
    });
    if (uidLimit) return uidLimit;

    const { url: supaUrl, serviceKey } = supaConfig();

    // STRICT server-side authorization: admin OR verified Cashfree entitlement only.
    const accessRes = await fetch(`${supaUrl}/rest/v1/rpc/instavault_check_enhancer_access`, {
      method: "POST",
      headers: restHeaders(serviceKey),
      body: JSON.stringify({
        p_uid: user.uid,
        p_email: user.email ?? "",
        p_email_verified: Boolean(user.emailVerified),
      }),
    });
    if (!accessRes.ok) {
      console.error(`enhancer access check failed: http_${accessRes.status}`);
      throw new HttpError(502, "authorization_check_failed");
    }
    const access = (await accessRes.json().catch(() => null)) as { allowed?: boolean } | null;
    if (access?.allowed !== true) {
      throw new HttpError(403, "forbidden");
    }

    const apiKey = env("OPENAI_API_KEY").trim();
    if (!apiKey) {
      throw new HttpError(503, "openai_not_configured");
    }

    const contentType = req.headers.get("content-type") ?? "";
    if (!contentType.toLowerCase().startsWith("multipart/form-data")) {
      throw new HttpError(415, "invalid_content_type");
    }

    const form = await req.formData().catch(() => {
      throw new HttpError(400, "invalid_form");
    });

    const savedMediaIdRaw = String(form.get("saved_media_id") ?? "").trim();
    const file = form.get("file");

    let sourceBytes: Uint8Array;
    let originalFilename: string;

    if (savedMediaIdRaw) {
      if (!isUuid(savedMediaIdRaw)) throw new HttpError(400, "invalid_saved_media_id");
      const metaRes = await fetch(
        `${supaUrl}/rest/v1/instavault_saved_media?id=eq.${encodeURIComponent(savedMediaIdRaw)}&user_id=eq.${encodeURIComponent(user.uid)}&limit=1`,
        { headers: restHeaders(serviceKey) },
      );
      if (!metaRes.ok) throw new HttpError(502, "database_error");
      const rows = (await metaRes.json().catch(() => [])) as Array<{
        storage_path?: string;
        filename?: string;
      }>;
      const row = rows?.[0];
      if (!row?.storage_path) throw new HttpError(404, "not_found");
      const signed = await storageSign(row.storage_path, 120);
      const dl = await fetch(signed);
      if (!dl.ok) throw new HttpError(502, "storage_download_failed");
      const arr = await dl.arrayBuffer();
      if (arr.byteLength === 0) throw new HttpError(422, "empty_file");
      if (arr.byteLength > MAX_SOURCE_BYTES) throw new HttpError(413, "file_too_large");
      sourceBytes = new Uint8Array(arr);
      originalFilename = safeFilename(String(form.get("filename") ?? row.filename ?? "image"), "png");
    } else {
      if (!(file instanceof File)) throw new HttpError(400, "missing_file");
      if (file.size === 0) throw new HttpError(422, "empty_file");
      if (file.size > MAX_SOURCE_BYTES) throw new HttpError(413, "file_too_large");
      sourceBytes = new Uint8Array(await file.arrayBuffer());
      originalFilename = safeFilename(String(form.get("filename") ?? file.name ?? "image"), "png");
    }

    const info = detectImage(sourceBytes);
    if (!info) throw new HttpError(415, "unsupported_image");

    const resolutionRaw = String(form.get("resolution") ?? "2K").toUpperCase();
    const targetQuality: "high" | "medium" = resolutionRaw === "4K" ? "high" : "medium";
    const resolutionLabel = resolutionRaw === "4K" ? "4K" : "2K";
    const saveToCloud = String(form.get("save_to_cloud") ?? "false").toLowerCase() === "true";

    const model = env("OPENAI_IMAGE_MODEL", DEFAULT_MODEL).trim() || DEFAULT_MODEL;
    const size = pickSize(info.width, info.height);

    const openAiForm = new FormData();
    openAiForm.append("model", model);
    openAiForm.append("prompt", buildEnhancementPrompt(targetQuality));
    openAiForm.append("quality", targetQuality);
    openAiForm.append("size", size);
    openAiForm.append("output_format", "png");
    openAiForm.append(
      "image",
      new Blob([sourceBytes as Uint8Array<ArrayBuffer>], { type: info.mime }),
      originalFilename,
    );

    const aiRes = await fetch("https://api.openai.com/v1/images/edits", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
      },
      body: openAiForm,
    });

    if (!aiRes.ok) {
      console.error(`openai enhance failed: http_${aiRes.status}`);
      throw new HttpError(aiRes.status === 429 ? 429 : 502, "openai_request_failed");
    }

    const aiJson = (await aiRes.json().catch(() => null)) as {
      data?: Array<{ b64_json?: string; url?: string }>;
    } | null;

    const first = aiJson?.data?.[0];
    let enhancedBytes: Uint8Array | null = null;
    let enhancedB64: string | null = first?.b64_json ?? null;

    if (enhancedB64) {
      enhancedBytes = base64ToBytes(enhancedB64);
    } else if (first?.url && first.url.startsWith("https://")) {
      const dl = await fetch(first.url);
      if (dl.ok) {
        enhancedBytes = new Uint8Array(await dl.arrayBuffer());
        let binary = "";
        const chunk = 0x8000;
        for (let i = 0; i < enhancedBytes.length; i += chunk) {
          binary += String.fromCharCode(...enhancedBytes.subarray(i, i + chunk));
        }
        enhancedB64 = btoa(binary);
      }
    }

    if (!enhancedBytes || !enhancedB64) {
      throw new HttpError(502, "openai_no_image_returned");
    }

    const enhancedInfo = detectImage(enhancedBytes);
    const enhancedMime = enhancedInfo?.mime ?? "image/png";
    const enhancedExt =
      enhancedMime === "image/jpeg" ? "jpg" : enhancedMime === "image/webp" ? "webp" : "png";
    const baseName = originalFilename.replace(/\.[^.]+$/, "");
    const enhancedFilename = `${baseName}_enhanced_${resolutionLabel.toLowerCase()}.${enhancedExt}`;

    let savedOriginalId: string | null = null;
    let savedEnhancedId: string | null = null;
    let originalUrl: string | null = null;
    let enhancedUrl: string | null = null;

    if (saveToCloud) {
      await ensureProfile(supaUrl, serviceKey, user);

      const jobId = crypto.randomUUID();
      const origPath = `${user.uid}/${jobId}/original`;
      const enhPath = `${user.uid}/${jobId}/enhanced`;

      await Promise.all([
        storageUpload(origPath, sourceBytes, info.mime),
        storageUpload(enhPath, enhancedBytes, enhancedMime),
      ]);

      const origInsert = await fetch(`${supaUrl}/rest/v1/instavault_saved_media`, {
        method: "POST",
        headers: restHeaders(serviceKey, { Prefer: "return=representation" }),
        body: JSON.stringify({
          user_id: user.uid,
          filename: originalFilename,
          storage_path: origPath,
          mime_type: info.mime,
          byte_size: sourceBytes.byteLength,
          width: info.width,
          height: info.height,
          kind: "original",
        }),
      });
      if (origInsert.ok) {
        const rows = await origInsert.json().catch(() => []);
        savedOriginalId = rows?.[0]?.id ?? null;
      }

      const enhInsert = await fetch(`${supaUrl}/rest/v1/instavault_saved_media`, {
        method: "POST",
        headers: restHeaders(serviceKey, { Prefer: "return=representation" }),
        body: JSON.stringify({
          user_id: user.uid,
          filename: enhancedFilename,
          storage_path: enhPath,
          mime_type: enhancedMime,
          byte_size: enhancedBytes.byteLength,
          width: enhancedInfo?.width ?? null,
          height: enhancedInfo?.height ?? null,
          kind: "enhanced",
          parent_media_id: savedOriginalId,
        }),
      });
      if (enhInsert.ok) {
        const rows = await enhInsert.json().catch(() => []);
        savedEnhancedId = rows?.[0]?.id ?? null;
      }

      [originalUrl, enhancedUrl] = await Promise.all([
        storageSign(origPath, SIGNED_URL_TTL_SECONDS),
        storageSign(enhPath, SIGNED_URL_TTL_SECONDS),
      ]);
    }

    return jsonResponse(
      {
        ok: true,
        model,
        resolution: resolutionLabel,
        enhanced_filename: enhancedFilename,
        enhanced_mime: enhancedMime,
        enhanced_width: enhancedInfo?.width ?? null,
        enhanced_height: enhancedInfo?.height ?? null,
        enhanced_bytes: enhancedBytes.byteLength,
        enhanced_data_url: `data:${enhancedMime};base64,${enhancedB64}`,
        saved_to_cloud: saveToCloud,
        saved_original_id: savedOriginalId,
        saved_enhanced_id: savedEnhancedId,
        original_signed_url: originalUrl,
        enhanced_signed_url: enhancedUrl,
        warning:
          "AI enhancement can reconstruct or slightly alter small text, numbers, labels, charts, and diagrams. Always compare against the original image.",
      },
      { origin },
    );
  } catch (error) {
    return handleFunctionError(error, origin, "enhance-image");
  }
});
