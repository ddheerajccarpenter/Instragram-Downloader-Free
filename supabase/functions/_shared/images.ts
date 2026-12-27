// Image signature sniffing and dimension parsing for PNG, JPEG and WebP.
// Declared MIME types and file extensions are never trusted.

export type ImageMime = "image/png" | "image/jpeg" | "image/webp";

export type ImageInfo = {
  mime: ImageMime;
  width: number;
  height: number;
};

export type Operation = "upscale_2x" | "upscale_4x";

export const MIN_DIMENSION = 16;
export const MAX_DIMENSION = 4096;
export const MAX_SOURCE_BYTES = 10 * 1024 * 1024;
export const MAX_RESULT_BYTES = 30 * 1024 * 1024;

function u32be(b: Uint8Array, offset: number): number {
  return (
    ((b[offset] << 24) |
      (b[offset + 1] << 16) |
      (b[offset + 2] << 8) |
      b[offset + 3]) >>>
    0
  );
}

function u16be(b: Uint8Array, offset: number): number {
  return (b[offset] << 8) | b[offset + 1];
}

function u16le(b: Uint8Array, offset: number): number {
  return b[offset] | (b[offset + 1] << 8);
}

function ascii(b: Uint8Array, offset: number, length: number): string {
  let out = "";
  for (let i = 0; i < length; i++) out += String.fromCharCode(b[offset + i]);
  return out;
}

function parsePng(b: Uint8Array): ImageInfo | null {
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (b.length < 24) return null;
  for (let i = 0; i < signature.length; i++) {
    if (b[i] !== signature[i]) return null;
  }
  if (ascii(b, 12, 4) !== "IHDR") return null;
  const width = u32be(b, 16);
  const height = u32be(b, 20);
  return { mime: "image/png", width, height };
}

function parseJpeg(b: Uint8Array): ImageInfo | null {
  if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8) return null;
  let i = 2;
  while (i + 3 < b.length) {
    if (b[i] !== 0xff) {
      i += 1;
      continue;
    }
    let marker = b[i + 1];
    // Fill bytes.
    while (marker === 0xff && i + 2 < b.length) {
      i += 1;
      marker = b[i + 1];
    }
    i += 2;
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      continue;
    }
    if (marker === 0xd9 || marker === 0xda) break; // EOI or start of scan.
    if (i + 1 >= b.length) break;
    const length = u16be(b, i);
    if (length < 2 || i + length > b.length) break;
    const isSof =
      marker >= 0xc0 &&
      marker <= 0xcf &&
      marker !== 0xc4 &&
      marker !== 0xc8 &&
      marker !== 0xcc;
    if (isSof) {
      if (length < 7 || i + 7 > b.length) return null;
      const height = u16be(b, i + 3);
      const width = u16be(b, i + 5);
      return { mime: "image/jpeg", width, height };
    }
    i += length;
  }
  return null;
}

function parseWebp(b: Uint8Array): ImageInfo | null {
  if (b.length < 30) return null;
  if (ascii(b, 0, 4) !== "RIFF" || ascii(b, 8, 4) !== "WEBP") return null;
  const chunk = ascii(b, 12, 4);
  if (chunk === "VP8X") {
    const width = 1 + (b[24] | (b[25] << 8) | (b[26] << 16));
    const height = 1 + (b[27] | (b[28] << 8) | (b[29] << 16));
    return { mime: "image/webp", width, height };
  }
  if (chunk === "VP8 ") {
    // Lossy: frame tag (3 bytes), start code 9d 01 2a, then 14-bit dimensions.
    if (b[23] !== 0x9d || b[24] !== 0x01 || b[25] !== 0x2a) return null;
    const width = u16le(b, 26) & 0x3fff;
    const height = u16le(b, 28) & 0x3fff;
    return { mime: "image/webp", width, height };
  }
  if (chunk === "VP8L") {
    if (b[20] !== 0x2f) return null;
    const bits = b[21] | (b[22] << 8) | (b[23] << 16) | (b[24] << 24);
    const width = 1 + (bits & 0x3fff);
    const height = 1 + ((bits >> 14) & 0x3fff);
    return { mime: "image/webp", width, height };
  }
  return null;
}

/** Detect a supported image by magic bytes and return its dimensions. */
export function detectImage(bytes: Uint8Array): ImageInfo | null {
  const png = parsePng(bytes);
  if (png) return png;
  const jpeg = parseJpeg(bytes);
  if (jpeg) return jpeg;
  const webp = parseWebp(bytes);
  if (webp) return webp;
  return null;
}

export function validateForOperation(
  width: number,
  height: number,
  operation: Operation,
): string | null {
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width < MIN_DIMENSION ||
    height < MIN_DIMENSION ||
    width > MAX_DIMENSION ||
    height > MAX_DIMENSION
  ) {
    return "invalid_dimensions";
  }
  if (operation === "upscale_4x") {
    if (width > 2048 || height > 2048) return "image_too_large_for_operation";
  } else if (width * height > 12_000_000) {
    return "image_too_large_for_operation";
  }
  return null;
}
