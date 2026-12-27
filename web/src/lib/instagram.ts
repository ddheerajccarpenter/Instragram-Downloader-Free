export function parseInstagramUrl(raw: string): {
  valid: boolean;
  shortcode?: string;
  kind?: 'post' | 'reel' | 'tv';
  normalizedUrl?: string;
} {
  const trimmed = raw.trim();
  if (!trimmed) return { valid: false };
  let parsed: URL;
  try {
    parsed = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
  } catch {
    return { valid: false };
  }
  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  if (host !== 'instagram.com' && host !== 'm.instagram.com') {
    return { valid: false };
  }
  const match = parsed.pathname.match(/^\/(p|reel|reels|tv)\/([A-Za-z0-9_-]{5,32})(?:\/|$)/);
  if (!match) return { valid: false };

  const rawKind = match[1];
  const kind = rawKind === 'p' ? 'post' : rawKind === 'tv' ? 'tv' : 'reel';
  const shortcode = match[2];
  return {
    valid: true,
    shortcode,
    kind,
    normalizedUrl: `https://www.instagram.com/${rawKind}/${shortcode}/`,
  };
}
