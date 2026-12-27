// InstaVault — Gemini AI Image Enhancement Edge Function (normal user feature).
//
// Security:
//   - Requires valid Firebase ID token (+ optional email allowlist).
//   - Reads `GEMINI_API_KEY` strictly server-side from Deno.env.
//   - Sends `GEMINI_API_KEY` via `x-goog-api-key` header (never URL query param).
//   - Validates uploaded image by magic bytes (PNG/JPEG/WebP, max 10 MB).
//   - Never overwrites the original image; optionally stores both privately in
//     `instavault-media` when `save_to_cloud=true`.
//   - Never logs image bytes or API keys.

import {
  HttpError,
  env,
  errorResponse,
  handleFunctionError,
  jsonResponse,
  originAllowed,
  preflightResponse,
} from "../_shared/http.ts";
import { ensureProfile, requireInstaVaultUser, restHeaders } from "../_shared/instavault.ts";
import { MAX_SOURCE_BYTES, detectImage } from "../_shared/images.ts";
import { storageSign, storageUpload } from "../_shared/storage.ts";
import { supaConfig } from "../_shared/supa.ts";

const DEFAULT_MODEL = "gemini-3-pro-image-preview";
const SIGNED_URL_TTL_SECONDS = 300;

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

function buildEnhancementPrompt(targetResolution: "2K" | "4K"): string {
  return [
    `Upscale and sharpen this image to crisp ${targetResolution} clarity while strictly preserving the exact original composition, colors, and content.`,
    "CRITICAL FOR EDUCATIONAL CONTENT: Do NOT alter, rewrite, fabricate, hallucinate, or distort any text, letters, numbers, labels, symbols, arrows, axes, diagrams, or chart data.",
    "Only reduce compression artifacts, improve edge sharpness, and clean background noise. Keep every word and number faithful to the source image.",
  ].join(" ");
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
    const user = await requireInstaVaultUser(req);

    const apiKey = env("GEMINI_API_KEY").trim();
    if (!apiKey) {
      throw new HttpError(503, "gemini_not_configured");
    }

    const contentType = req.headers.get("content-type") ?? "";
    if (!contentType.toLowerCase().startsWith("multipart/form-data")) {
      throw new HttpError(415, "invalid_content_type");
    }

    const form = await req.formData().catch(() => {
      throw new HttpError(400, "invalid_form");
    });

    const file = form.get("file");
    if (!(file instanceof File)) throw new HttpError(400, "missing_file");
    if (file.size === 0) throw new HttpError(422, "empty_file");
    if (file.size > MAX_SOURCE_BYTES) throw new HttpError(413, "file_too_large");

    const sourceBytes = new Uint8Array(await file.arrayBuffer());
    const info = detectImage(sourceBytes);
    if (!info) throw new HttpError(415, "unsupported_image");

    const resolutionRaw = String(form.get("resolution") ?? "2K").toUpperCase();
    const targetResolution: "2K" | "4K" = resolutionRaw === "4K" ? "4K" : "2K";
    const saveToCloud = String(form.get("save_to_cloud") ?? "false").toLowerCase() === "true";
    const originalFilename = safeFilename(String(form.get("filename") ?? file.name ?? "image"), "jpg");

    const model = env("GEMINI_IMAGE_MODEL", DEFAULT_MODEL).trim() || DEFAULT_MODEL;
    const endpoint =
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

    const geminiRes = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        contents: [
          {
            role: "user",
            parts: [
              { text: buildEnhancementPrompt(targetResolution) },
              {
                inline_data: {
                  mime_type: info.mime,
                  data: bytesToBase64(sourceBytes),
                },
              },
            ],
          },
        ],
        generationConfig: {
          responseModalities: ["IMAGE", "TEXT"],
          imageConfig: {
            imageSize: targetResolution,
          },
        },
      }),
    });

    if (!geminiRes.ok) {
      console.error(`gemini enhance failed: http_${geminiRes.status}`);
      throw new HttpError(geminiRes.status === 429 ? 429 : 502, "gemini_request_failed");
    }

    const geminiJson = await geminiRes.json().catch(() => null) as {
      candidates?: Array<{
        content?: {
          parts?: Array<{
            inlineData?: { mimeType?: string; data?: string };
            inline_data?: { mime_type?: string; data?: string };
          }>;
        };
      }>;
    } | null;

    const parts = geminiJson?.candidates?.[0]?.content?.parts ?? [];
    const imagePart = parts.find((p) => p.inlineData?.data || p.inline_data?.data);
    const enhancedB64 = imagePart?.inlineData?.data ?? imagePart?.inline_data?.data ?? null;
    if (!enhancedB64) {
      throw new HttpError(502, "gemini_no_image_returned");
    }

    const enhancedBytes = base64ToBytes(enhancedB64);
    const enhancedInfo = detectImage(enhancedBytes);
    const enhancedMime =
      enhancedInfo?.mime ??
      imagePart?.inlineData?.mimeType ??
      imagePart?.inline_data?.mime_type ??
      "image/png";

    const enhancedExt =
      enhancedMime === "image/jpeg" ? "jpg" : enhancedMime === "image/webp" ? "webp" : "png";
    const baseName = originalFilename.replace(/\.[^.]+$/, "");
    const enhancedFilename = `${baseName}_enhanced_${targetResolution.toLowerCase()}.${enhancedExt}`;

    let savedOriginalId: string | null = null;
    let savedEnhancedId: string | null = null;
    let originalUrl: string | null = null;
    let enhancedUrl: string | null = null;

    if (saveToCloud) {
      const { url, serviceKey } = supaConfig();
      await ensureProfile(url, serviceKey, user);

      const jobId = crypto.randomUUID();
      const origPath = `${user.uid}/${jobId}/original`;
      const enhPath = `${user.uid}/${jobId}/enhanced`;

      await Promise.all([
        storageUpload(origPath, sourceBytes, info.mime),
        storageUpload(enhPath, enhancedBytes, enhancedMime),
      ]);

      const origInsert = await fetch(`${url}/rest/v1/instavault_saved_media`, {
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

      const enhInsert = await fetch(`${url}/rest/v1/instavault_saved_media`, {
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
        resolution: targetResolution,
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
          "AI upscaling can reconstruct or slightly alter small text, numbers, labels, charts, and diagrams. Always compare against the original image.",
      },
      { origin },
    );
  } catch (error) {
    return handleFunctionError(error, origin, "enhance-image");
  }
});
