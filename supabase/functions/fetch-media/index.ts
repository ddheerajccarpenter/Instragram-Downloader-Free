// InstaVault — Modular Instagram Media Retrieval Edge Function.
//
// Policy & API compliance:
//   - Official Instagram Graph API ONLY returns media owned by an authorized
//     OAuth-connected Business/Creator account.
//   - Instagram oEmbed explicitly prohibits extracting/downloading media files.
//   - This function NEVER scrapes Instagram or bypasses private/auth controls.
//   - If a link cannot be fetched via authorized Graph API access, it returns
//     a clear, honest status (`unsupported_or_unauthorized_url`) so the user
//     can upload owned/authorized media directly inside InstaVault.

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

function titleFromCaption(caption: string, shortcode: string): string {
  const firstLine = caption
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find(Boolean);
  if (!firstLine) return `Instagram Post ${shortcode}`;
  return firstLine.slice(0, 120);
}

/**
 * Authorized Instagram Graph API provider.
 * Requires `INSTAGRAM_GRAPH_ACCESS_TOKEN` and `INSTAGRAM_IG_USER_ID` configured
 * server-side for the user's own connected Business/Creator Instagram account.
 */
async function tryOfficialGraphApi(shortcode: string): Promise<RetrievalResult | null> {
  const accessToken = env("INSTAGRAM_GRAPH_ACCESS_TOKEN").trim();
  const igUserId = env("INSTAGRAM_IG_USER_ID").trim();
  if (!accessToken || !igUserId) return null;

  const fields =
    "id,caption,media_type,media_url,thumbnail_url,permalink,children{id,media_type,media_url,thumbnail_url}";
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
  const payload = await res.json().catch(() => null) as {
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

Deno.serve(async (req: Request): Promise<Response> => {
  const origin = req.headers.get("origin");
  if (req.method === "OPTIONS") return preflightResponse(req);
  if (!originAllowed(origin)) return errorResponse(403, "origin_not_allowed", origin);
  if (req.method !== "POST") return errorResponse(405, "method_not_allowed", origin);

  try {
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

    const graphResult = await tryOfficialGraphApi(parsed.shortcode);
    if (graphResult) {
      return jsonResponse(graphResult, { origin });
    }

    const graphConfigured = Boolean(
      env("INSTAGRAM_GRAPH_ACCESS_TOKEN").trim() && env("INSTAGRAM_IG_USER_ID").trim(),
    );

    return jsonResponse(
      {
        ok: false,
        code: graphConfigured ? "post_not_accessible" : "graph_api_not_configured",
        shortcode: parsed.shortcode,
        message: graphConfigured
          ? "This post is not accessible via your connected Instagram Graph API account. Instagram restricts programmatic downloading of third-party posts. You can upload owned/authorized images directly below."
          : "Official Instagram Graph API access is not configured yet. Instagram does not permit downloading arbitrary third-party post or Reel links without authorization. You can still upload owned or authorized images/media below to rename and batch-download them separately.",
      },
      { status: 422, origin },
    );
  } catch (error) {
    return handleFunctionError(error, origin, "fetch-media");
  }
});
