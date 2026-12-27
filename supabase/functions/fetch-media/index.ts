// InstaVault — Modular Instagram Media Retrieval & Safe CDN Download Proxy.
//
// Provider order (100% server-side secrets, zero scraping or auth bypasses):
//   1. Official Meta Instagram Graph API (owned Business/Creator accounts):
//      requires `INSTAGRAM_GRAPH_ACCESS_TOKEN` + `INSTAGRAM_IG_USER_ID`.
//   2. Optional licensed external media API provider (e.g. a RapidAPI/licensed
//      vendor you explicitly configure):
//      requires `EXTERNAL_IG_API_URL` + `EXTERNAL_IG_API_KEY`
//      (optional `EXTERNAL_IG_API_HOST`).
//
// Download proxy (`?action=download`):
//   - Strictly allowlists HTTPS Meta CDN hosts (`*.cdninstagram.com`, `*.fbcdn.net`)
//     to eliminate browser CORS errors while preventing SSRF.
//   - Blocks redirects, caps payload size, validates media MIME, and sets
//     `Content-Disposition: attachment` so custom numbered filenames are preserved.

import {
  HttpError,
  env,
  errorResponse,
  handleFunctionError,
  jsonResponse,
  originAllowed,
  preflightResponse,
  readJsonObject,
} from "../_shared/http.ts";
import { requireInstaVaultUser } from "../_shared/instavault.ts";
import { clientIp, enforceRateLimit } from "../_shared/ratelimit.ts";

const MAX_PROXY_BYTES = 50 * 1024 * 1024; // 50 MB

type RetrievedItem = {
  index: number;
  media_type: "image" | "video";
  url: string;
  thumbnail_url?: string;
  extension: string;
};

type RetrievalResult = {
  ok: true;
  provider: string;
  title: string;
  caption: string;
  shortcode: string;
  items: RetrievedItem[];
};

function parseInstagramShortcode(rawUrl: string): { shortcode: string; kind: string } | null {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return null;
  }
  const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
  if (host !== "instagram.com" && host !== "m.instagram.com") return null;
  const match = parsed.pathname.match(/^\/(p|reel|reels|tv)\/([A-Za-z0-9_-]{5,32})(?:\/|$)/);
  if (!match) return null;
  return { kind: match[1], shortcode: match[2] };
}

function isAllowedCdnUrl(rawUrl: string): URL | null {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:") return null;
  const host = parsed.hostname.toLowerCase();
  if (
    host === "cdninstagram.com" ||
    host.endsWith(".cdninstagram.com") ||
    host === "fbcdn.net" ||
    host.endsWith(".fbcdn.net")
  ) {
    return parsed;
  }
  return null;
}

function sanitizeDownloadFilename(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/[^A-Za-z0-9._-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 140);
  return cleaned || "instavault_media";
}

function titleFromCaption(caption: string, shortcode: string): string {
  const firstLine = caption
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find(Boolean);
  if (!firstLine) return `Instagram Post ${shortcode}`;
  return firstLine.slice(0, 120);
}

/** Provider 1: Official Meta Instagram Graph API (supports up to 50 carousel slides). */
async function tryOfficialGraphApi(shortcode: string): Promise<RetrievalResult | null> {
  const accessToken = env("INSTAGRAM_GRAPH_ACCESS_TOKEN").trim();
  const igUserId = env("INSTAGRAM_IG_USER_ID").trim();
  if (!accessToken || !igUserId) return null;

  const fields =
    "id,caption,media_type,media_url,thumbnail_url,permalink,children.limit(50){id,media_type,media_url,thumbnail_url}";
  const apiUrl = new URL(`https://graph.facebook.com/v22.0/${encodeURIComponent(igUserId)}/media`);
  apiUrl.searchParams.set("fields", fields);
  apiUrl.searchParams.set("limit", "50");

  const res = await fetch(apiUrl.toString(), {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    console.error(`instagram graph api failed: http_${res.status}`);
    return null;
  }
  const payload = (await res.json().catch(() => null)) as {
    data?: Array<{
      id?: string;
      caption?: string;
      media_type?: string;
      media_url?: string;
      thumbnail_url?: string;
      permalink?: string;
      children?: {
        data?: Array<{
          id?: string;
          media_type?: string;
          media_url?: string;
          thumbnail_url?: string;
        }>;
      };
    }>;
  } | null;

  const match = payload?.data?.find(
    (entry) => typeof entry.permalink === "string" && entry.permalink.includes(`/${shortcode}/`),
  );
  if (!match) return null;

  const rawChildren =
    match.media_type === "CAROUSEL_ALBUM" && Array.isArray(match.children?.data)
      ? match.children!.data!
      : [match];

  const items: RetrievedItem[] = [];
  rawChildren.forEach((child, idx) => {
    if (!child.media_url) return;
    const isVideo = child.media_type === "VIDEO";
    items.push({
      index: idx + 1,
      media_type: isVideo ? "video" : "image",
      url: child.media_url,
      thumbnail_url: child.thumbnail_url ?? (isVideo ? undefined : child.media_url),
      extension: isVideo ? "mp4" : "jpg",
    });
  });

  if (items.length === 0) return null;
  const caption = typeof match.caption === "string" ? match.caption : "";

  return {
    ok: true,
    provider: "instagram_graph_api",
    title: titleFromCaption(caption, shortcode),
    caption,
    shortcode,
    items,
  };
}

/**
 * Provider 2: Configurable external licensed media API adapter.
 * Accepts common JSON shapes (`items[]`, `media[]`, `result[]`, or `data[]`).
 */
async function tryExternalLicensedApi(rawUrl: string, shortcode: string): Promise<RetrievalResult | null> {
  const endpoint = env("EXTERNAL_IG_API_URL").trim();
  const apiKey = env("EXTERNAL_IG_API_KEY").trim();
  const apiHost = env("EXTERNAL_IG_API_HOST").trim();
  if (!endpoint || !apiKey) return null;

  let target: URL;
  try {
    target = new URL(endpoint);
  } catch {
    console.error("external ig api url invalid");
    return null;
  }
  if (target.protocol !== "https:") return null;
  target.searchParams.set("url", rawUrl);

  const headers: Record<string, string> = { Accept: "application/json" };
  if (apiHost) {
    headers["x-rapidapi-key"] = apiKey;
    headers["x-rapidapi-host"] = apiHost;
  } else {
    headers["Authorization"] = `Bearer ${apiKey}`;
  }

  const res = await fetch(target.toString(), { headers });
  if (!res.ok) {
    console.error(`external ig api failed: http_${res.status}`);
    return null;
  }

  const json = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  if (!json) return null;

  const list =
    (Array.isArray(json.items) && json.items) ||
    (Array.isArray(json.media) && json.media) ||
    (Array.isArray(json.result) && json.result) ||
    (Array.isArray(json.data) && json.data) ||
    [];

  const items: RetrievedItem[] = [];
  list.slice(0, 50).forEach((entry, idx) => {
    if (!entry || typeof entry !== "object") return;
    const obj = entry as Record<string, unknown>;
    const url =
      typeof obj.url === "string"
        ? obj.url
        : typeof obj.media_url === "string"
          ? obj.media_url
          : typeof obj.download_url === "string"
            ? obj.download_url
            : "";
    if (!url || !url.startsWith("https://")) return;
    const typeRaw = String(obj.media_type ?? obj.type ?? "").toLowerCase();
    const isVideo = typeRaw.includes("video") || /\.mp4(\?|$)/i.test(url);
    const thumb =
      typeof obj.thumbnail_url === "string"
        ? obj.thumbnail_url
        : typeof obj.thumbnail === "string"
          ? obj.thumbnail
          : isVideo
            ? undefined
            : url;
    items.push({
      index: idx + 1,
      media_type: isVideo ? "video" : "image",
      url,
      thumbnail_url: thumb,
      extension: isVideo ? "mp4" : "jpg",
    });
  });

  if (items.length === 0) return null;
  const caption =
    typeof json.caption === "string"
      ? json.caption
      : typeof json.title === "string"
        ? json.title
        : "";

  return {
    ok: true,
    provider: "external_licensed_api",
    title: titleFromCaption(caption, shortcode),
    caption,
    shortcode,
    items,
  };
}

/** SSRF-safe streaming download proxy for Meta CDN URLs (solves browser CORS download errors). */
async function handleDownloadProxy(req: Request, origin: string | null): Promise<Response> {
  const ipLimit = await enforceRateLimit({
    scope: "fetch-proxy:ip",
    key: clientIp(req),
    limit: 30,
    windowSeconds: 60,
    origin,
  });
  if (ipLimit) return ipLimit;

  const user = await requireInstaVaultUser(req);
  const uidLimit = await enforceRateLimit({
    scope: "fetch-proxy:uid",
    key: user.uid,
    limit: 40,
    windowSeconds: 60,
    origin,
  });
  if (uidLimit) return uidLimit;

  const body = await readJsonObject(req);
  const rawMediaUrl = typeof body.url === "string" ? body.url : "";
  const allowedUrl = isAllowedCdnUrl(rawMediaUrl);
  if (!allowedUrl) {
    throw new HttpError(400, "disallowed_media_host");
  }

  const filename = sanitizeDownloadFilename(
    typeof body.filename === "string" ? body.filename : "instavault_media",
  );

  const upstream = await fetch(allowedUrl.toString(), { redirect: "error" });
  if (!upstream.ok) {
    throw new HttpError(upstream.status === 404 ? 404 : 502, "media_upstream_failed");
  }

  const contentType = upstream.headers.get("content-type") ?? "application/octet-stream";
  if (!/^(image\/|video\/mp4)/i.test(contentType)) {
    throw new HttpError(415, "unsupported_media_type");
  }

  const declaredLength = Number(upstream.headers.get("content-length") ?? "0");
  if (declaredLength > MAX_PROXY_BYTES) {
    throw new HttpError(413, "file_too_large");
  }

  const bytes = new Uint8Array(await upstream.arrayBuffer());
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_PROXY_BYTES) {
    throw new HttpError(413, "file_too_large");
  }

  const headers = new Headers({
    "Content-Type": contentType,
    "Content-Disposition": `attachment; filename="${filename}"`,
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  if (origin && originAllowed(origin)) {
    headers.set("Access-Control-Allow-Origin", origin);
    headers.set("Vary", "Origin");
  }
  return new Response(bytes, { status: 200, headers });
}

Deno.serve(async (req: Request): Promise<Response> => {
  const origin = req.headers.get("origin");
  if (req.method === "OPTIONS") return preflightResponse(req);
  if (!originAllowed(origin)) return errorResponse(403, "origin_not_allowed", origin);
  if (req.method !== "POST") return errorResponse(405, "method_not_allowed", origin);

  const action = new URL(req.url).searchParams.get("action") ?? "fetch";

  try {
    if (action === "download") {
      return await handleDownloadProxy(req, origin);
    }

    const ipLimit = await enforceRateLimit({
      scope: "fetch-media:ip",
      key: clientIp(req),
      limit: 30,
      windowSeconds: 60,
      origin,
    });
    if (ipLimit) return ipLimit;

    const user = await requireInstaVaultUser(req);
    const uidLimit = await enforceRateLimit({
      scope: "fetch-media:uid",
      key: user.uid,
      limit: 20,
      windowSeconds: 60,
      origin,
    });
    if (uidLimit) return uidLimit;

    const body = await readJsonObject(req);
    const rawUrl = typeof body.url === "string" ? body.url.trim() : "";
    const parsed = parseInstagramShortcode(rawUrl);
    if (!parsed) {
      throw new HttpError(422, "invalid_instagram_url");
    }

    const normalizedUrl = `https://www.instagram.com/${parsed.kind}/${parsed.shortcode}/`;

    const graphResult = await tryOfficialGraphApi(parsed.shortcode);
    if (graphResult) {
      return jsonResponse(graphResult, { origin });
    }

    const externalResult = await tryExternalLicensedApi(normalizedUrl, parsed.shortcode);
    if (externalResult) {
      return jsonResponse(externalResult, { origin });
    }

    const providerConfigured = Boolean(
      (env("INSTAGRAM_GRAPH_ACCESS_TOKEN").trim() && env("INSTAGRAM_IG_USER_ID").trim()) ||
        (env("EXTERNAL_IG_API_URL").trim() && env("EXTERNAL_IG_API_KEY").trim()),
    );

    return jsonResponse(
      {
        ok: false,
        code: providerConfigured ? "post_not_accessible" : "graph_api_not_configured",
        shortcode: parsed.shortcode,
        message: providerConfigured
          ? "This post is not accessible through the configured Instagram provider. You can upload owned or authorized images below to rename and download them one by one."
          : "No Instagram media provider is configured yet (Graph API or licensed external API). You can upload owned or authorized images below to rename and download them one by one.",
      },
      { status: 422, origin },
    );
  } catch (error) {
    return handleFunctionError(error, origin, "fetch-media");
  }
});
