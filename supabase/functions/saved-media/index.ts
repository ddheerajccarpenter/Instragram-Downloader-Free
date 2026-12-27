// InstaVault — Private Saved Media Edge Function.
// Every action verifies the caller's Firebase ID token and scopes strictly to `user.uid`.

import {
  HttpError,
  errorResponse,
  handleFunctionError,
  isUuid,
  jsonResponse,
  originAllowed,
  preflightResponse,
  readJsonObject,
} from "../_shared/http.ts";
import { ensureProfile, requireInstaVaultUser, restHeaders } from "../_shared/instavault.ts";
import { MAX_SOURCE_BYTES, detectImage } from "../_shared/images.ts";
import { storageDelete, storageSign, storageUpload } from "../_shared/storage.ts";
import { supaConfig } from "../_shared/supa.ts";
import { clientIp, enforceRateLimit } from "../_shared/ratelimit.ts";

const SIGNED_URL_TTL_SECONDS = 300;

Deno.serve(async (req: Request): Promise<Response> => {
  const origin = req.headers.get("origin");
  if (req.method === "OPTIONS") return preflightResponse(req);
  if (!originAllowed(origin)) return errorResponse(403, "origin_not_allowed", origin);
  if (req.method !== "POST") return errorResponse(405, "method_not_allowed", origin);

  const action = new URL(req.url).searchParams.get("action") ?? "list";

  try {
    const ipLimit = await enforceRateLimit({
      scope: "saved-media:ip",
      key: clientIp(req),
      limit: 40,
      windowSeconds: 60,
      origin,
    });
    if (ipLimit) return ipLimit;

    const user = await requireInstaVaultUser(req);
    const uidLimit = await enforceRateLimit({
      scope: action === "upload" ? "saved-media-upload:uid" : "saved-media:uid",
      key: user.uid,
      limit: action === "upload" ? 15 : 40,
      windowSeconds: 60,
      origin,
    });
    if (uidLimit) return uidLimit;

    const { url, serviceKey } = supaConfig();
    await ensureProfile(url, serviceKey, user);

    if (action === "list") {
      const res = await fetch(
        `${url}/rest/v1/instavault_saved_media?user_id=eq.${encodeURIComponent(user.uid)}&order=created_at.desc&limit=100`,
        { headers: restHeaders(serviceKey) },
      );
      if (!res.ok) throw new HttpError(502, "database_error");
      const items = await res.json().catch(() => []);
      return jsonResponse({ ok: true, items }, { origin });
    }

    if (action === "upload") {
      const form = await req.formData().catch(() => {
        throw new HttpError(400, "invalid_form");
      });
      const file = form.get("file");
      if (!(file instanceof File)) throw new HttpError(400, "missing_file");
      if (file.size === 0 || file.size > MAX_SOURCE_BYTES) throw new HttpError(422, "invalid_file_size");

      const bytes = new Uint8Array(await file.arrayBuffer());
      const info = detectImage(bytes);
      if (!info) throw new HttpError(415, "unsupported_image");

      const rawName = String(form.get("filename") ?? file.name ?? "image.jpg");
      const filename = rawName.replace(/[^A-Za-z0-9._-]+/g, "_").slice(0, 180) || "image.jpg";
      const storagePath = `${user.uid}/${crypto.randomUUID()}/original`;
      await storageUpload(storagePath, bytes, info.mime);

      const insertRes = await fetch(`${url}/rest/v1/instavault_saved_media`, {
        method: "POST",
        headers: restHeaders(serviceKey, { Prefer: "return=representation" }),
        body: JSON.stringify({
          user_id: user.uid,
          filename,
          storage_path: storagePath,
          mime_type: info.mime,
          byte_size: bytes.byteLength,
          width: info.width,
          height: info.height,
          kind: "original",
        }),
      });
      if (!insertRes.ok) {
        await storageDelete([storagePath]).catch(() => {});
        throw new HttpError(502, "database_error");
      }
      const rows = await insertRes.json().catch(() => []);
      const signedUrl = await storageSign(storagePath, SIGNED_URL_TTL_SECONDS);
      return jsonResponse({ ok: true, item: rows?.[0] ?? null, signed_url: signedUrl }, { origin });
    }

    if (action === "sign-url") {
      const body = await readJsonObject(req);
      if (!isUuid(body.id)) throw new HttpError(400, "invalid_id");
      const res = await fetch(
        `${url}/rest/v1/instavault_saved_media?id=eq.${encodeURIComponent(body.id)}&user_id=eq.${encodeURIComponent(user.uid)}&limit=1`,
        { headers: restHeaders(serviceKey) },
      );
      if (!res.ok) throw new HttpError(502, "database_error");
      const rows = await res.json().catch(() => []);
      const row = rows?.[0];
      if (!row?.storage_path) throw new HttpError(404, "not_found");
      const signedUrl = await storageSign(row.storage_path, SIGNED_URL_TTL_SECONDS);
      return jsonResponse({ ok: true, url: signedUrl, expires_in: SIGNED_URL_TTL_SECONDS }, { origin });
    }

    if (action === "delete") {
      const body = await readJsonObject(req);
      if (!isUuid(body.id)) throw new HttpError(400, "invalid_id");
      const res = await fetch(
        `${url}/rest/v1/instavault_saved_media?id=eq.${encodeURIComponent(body.id)}&user_id=eq.${encodeURIComponent(user.uid)}&limit=1`,
        { headers: restHeaders(serviceKey) },
      );
      if (!res.ok) throw new HttpError(502, "database_error");
      const rows = await res.json().catch(() => []);
      const row = rows?.[0];
      if (!row) throw new HttpError(404, "not_found");

      await storageDelete([row.storage_path]);
      await fetch(
        `${url}/rest/v1/instavault_saved_media?id=eq.${encodeURIComponent(body.id)}&user_id=eq.${encodeURIComponent(user.uid)}`,
        { method: "DELETE", headers: restHeaders(serviceKey) },
      );
      return jsonResponse({ ok: true, deleted: true }, { origin });
    }

    throw new HttpError(404, "unknown_action");
  } catch (error) {
    return handleFunctionError(error, origin, "saved-media");
  }
});
