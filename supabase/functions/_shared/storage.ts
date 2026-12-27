// Private storage helpers for administrator image jobs.
// The bucket is private and has no client policies; only the server signs or
// removes objects, and signed URLs live for a few minutes only.

import { HttpError } from "./http.ts";
import { supaConfig } from "./supa.ts";

export const IMAGE_BUCKET = "instavault-media";

export async function storageUpload(
  path: string,
  bytes: Uint8Array,
  contentType: string,
): Promise<void> {
  const { url, serviceKey } = supaConfig();
  const body = new Uint8Array(new ArrayBuffer(bytes.byteLength));
  body.set(bytes);
  const res = await fetch(
    `${url}/storage/v1/object/${IMAGE_BUCKET}/${path}`,
    {
      method: "POST",
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        "Content-Type": contentType,
        "cache-control": "no-store",
      },
      body,
    },
  );
  if (!res.ok) {
    console.error(`storage upload failed: http_${res.status}`);
    throw new HttpError(502, "storage_upload_failed");
  }
}

/** Returns the number of objects physically removed. Missing objects are 0. */
export async function storageDelete(paths: string[]): Promise<number> {
  if (paths.length === 0) return 0;
  const { url, serviceKey } = supaConfig();
  const res = await fetch(`${url}/storage/v1/object/${IMAGE_BUCKET}`, {
    method: "DELETE",
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ prefixes: paths }),
  });
  if (!res.ok) {
    console.error(`storage delete failed: http_${res.status}`);
    throw new HttpError(502, "storage_delete_failed");
  }
  const data = await res.json().catch(() => []);
  return Array.isArray(data) ? data.length : 0;
}

export async function storageSign(
  path: string,
  expiresInSeconds: number,
): Promise<string> {
  const { url, publicUrl, serviceKey } = supaConfig();
  const res = await fetch(
    `${url}/storage/v1/object/sign/${IMAGE_BUCKET}/${path}`,
    {
      method: "POST",
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ expiresIn: expiresInSeconds }),
    },
  );
  if (!res.ok) {
    console.error(`storage sign failed: http_${res.status}`);
    throw new HttpError(502, "storage_sign_failed");
  }
  const data = await res.json().catch(() => null);
  const signed = data?.signedURL;
  if (typeof signed !== "string" || signed.length === 0) {
    throw new HttpError(502, "storage_sign_failed");
  }
  if (/^https?:\/\//i.test(signed)) return signed;
  return `${publicUrl}/storage/v1${signed.startsWith("/") ? "" : "/"}${signed}`;
}
