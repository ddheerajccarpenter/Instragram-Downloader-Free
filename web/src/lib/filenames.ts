// Intelligent automatic filename generator for InstaVault downloads.
// Example:
//   generateFilename("Top 10 Habits To Do When You Wake Up", 1, "jpg")
//   -> "Top_10_Habits_To_Do_When_You_Wake_Up_01.jpg"

const MAX_STEM_LENGTH = 56;
const STOP_INVALID = /[<>:"/\\|?*\x00-\x1f#%&{}$!'@+`=;,]+/g;

export function sanitizeTitleStem(rawTitle: string, fallback = 'InstaVault_Media'): string {
  const firstLine = rawTitle
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find(Boolean) ?? '';

  const cleaned = firstLine
    // Remove emojis/non-printable symbols while keeping letters, digits, spaces, hyphens
    .replace(/[^\p{L}\p{N}\s_-]/gu, '')
    .replace(STOP_INVALID, ' ')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^[_-]+|[_-]+$/g, '');

  if (!cleaned) return fallback;
  if (cleaned.length <= MAX_STEM_LENGTH) return cleaned;

  const sliced = cleaned.slice(0, MAX_STEM_LENGTH);
  const lastUnderscore = sliced.lastIndexOf('_');
  return (lastUnderscore > 20 ? sliced.slice(0, lastUnderscore) : sliced).replace(/[_-]+$/g, '');
}

export function normalizeExtension(extOrMime: string): string {
  const lower = extOrMime.toLowerCase().replace(/^\./, '').trim();
  if (lower === 'image/jpeg' || lower === 'jpeg' || lower === 'jpg') return 'jpg';
  if (lower === 'image/png' || lower === 'png') return 'png';
  if (lower === 'image/webp' || lower === 'webp') return 'webp';
  if (lower === 'video/mp4' || lower === 'mp4') return 'mp4';
  return 'jpg';
}

export function generateFilename(
  title: string,
  slideNumber: number,
  extOrMime: string,
  options: { fallbackStem?: string; uniqueSuffix?: string } = {},
): string {
  const stem = sanitizeTitleStem(title, options.fallbackStem || 'InstaVault_Post');
  const ext = normalizeExtension(extOrMime);
  const padded = String(Math.max(1, Math.floor(slideNumber))).padStart(2, '0');
  const suffix = options.uniqueSuffix ? `_${options.uniqueSuffix.replace(/[^A-Za-z0-9]/g, '').slice(0, 6)}` : '';
  return `${stem}_${padded}${suffix}.${ext}`;
}

/**
 * Generate a collision-free list of filenames for a carousel or upload batch.
 * Never returns duplicate names even if two items share the same base title.
 */
export function generateUniqueFilenames(
  title: string,
  extensions: string[],
  existingNames: Iterable<string> = [],
  fallbackStem = 'InstaVault_Post',
): string[] {
  const used = new Set<string>();
  for (const name of existingNames) used.add(name.toLowerCase());

  return extensions.map((ext, idx) => {
    let candidate = generateFilename(title, idx + 1, ext, { fallbackStem });
    let counter = 1;
    while (used.has(candidate.toLowerCase())) {
      const shortTag = `${Math.random().toString(36).slice(2, 5)}${counter}`;
      candidate = generateFilename(title, idx + 1, ext, {
        fallbackStem,
        uniqueSuffix: shortTag,
      });
      counter += 1;
    }
    used.add(candidate.toLowerCase());
    return candidate;
  });
}

export function buildEnhancedFilename(originalFilename: string, resolution: '2K' | '4K', extOrMime = 'png'): string {
  const ext = normalizeExtension(extOrMime);
  const withoutExt = originalFilename.replace(/\.[^.]+$/, '');
  const cleanStem = sanitizeTitleStem(withoutExt, 'InstaVault_Image');
  return `${cleanStem}_enhanced_${resolution.toLowerCase()}.${ext}`;
}
