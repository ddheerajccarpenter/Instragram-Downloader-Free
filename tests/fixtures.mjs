// Image fixtures generated in code (no binary files needed in the repo).

import zlib from "node:zlib";

function crc32(buffer) {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i++) {
    crc ^= buffer[i];
    for (let k = 0; k < 8; k++) {
      crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const typeAndData = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(typeAndData), 0);
  return Buffer.concat([length, typeAndData, crc]);
}

/** A real, decodable RGB PNG (solid color with a diagonal stripe). */
export function makePng(width = 64, height = 64) {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // color type RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const rowLength = 1 + width * 3;
  const raw = Buffer.alloc(rowLength * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * rowLength;
    raw[rowStart] = 0; // filter: none
    for (let x = 0; x < width; x++) {
      const pixel = rowStart + 1 + x * 3;
      const stripe = x === y || x + y === width - 1;
      raw[pixel] = stripe ? 229 : 17;
      raw[pixel + 1] = stripe ? 74 : 20;
      raw[pixel + 2] = stripe ? 47 : 24;
    }
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", idat),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

/**
 * A PNG header declaring arbitrary dimensions. Only used to exercise header
 * validation paths (dimension limits); the pixel data is intentionally tiny.
 */
export function makePngHeader(width, height, extraBytes = 0) {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([
    signature,
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", zlib.deflateSync(Buffer.alloc(16))),
    pngChunk("IEND", Buffer.alloc(0)),
    Buffer.alloc(extraBytes),
  ]);
}

/** Minimal JPEG header (SOI + SOF0 + EOI) with declared dimensions. */
export function makeJpegHeader(width = 64, height = 64) {
  const sof = Buffer.from([
    0xff, 0xc0, 0x00, 0x11, 0x08,
    (height >> 8) & 0xff, height & 0xff,
    (width >> 8) & 0xff, width & 0xff,
    0x03, 0x01, 0x11, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01,
  ]);
  return Buffer.concat([Buffer.from([0xff, 0xd8]), sof, Buffer.from([0xff, 0xd9])]);
}

/** Minimal WebP VP8X header with declared canvas size. */
export function makeWebpHeader(width = 64, height = 64) {
  const header = Buffer.alloc(30);
  header.write("RIFF", 0, "ascii");
  header.writeUInt32LE(22, 4);
  header.write("WEBP", 8, "ascii");
  header.write("VP8X", 12, "ascii");
  header.writeUInt32LE(10, 16);
  header[20] = 0;
  const canvasWidth = width - 1;
  const canvasHeight = height - 1;
  header[24] = canvasWidth & 0xff;
  header[25] = (canvasWidth >> 8) & 0xff;
  header[26] = (canvasWidth >> 16) & 0xff;
  header[27] = canvasHeight & 0xff;
  header[28] = (canvasHeight >> 8) & 0xff;
  header[29] = (canvasHeight >> 16) & 0xff;
  return header;
}

export function buildUploadForm({
  bytes,
  filename = "sample.png",
  mime = "image/png",
  operation = "upscale_2x",
}) {
  const form = new FormData();
  form.append("operation", operation);
  form.append("file", new Blob([bytes], { type: mime }), filename);
  return form;
}
