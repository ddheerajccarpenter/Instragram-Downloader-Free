// AI provider adapter for the administrator-only image enhancer.
//
// Providers:
//   - replicate: Real-ESRGAN style model over the Replicate HTTP API. Requires
//     REPLICATE_API_TOKEN and REPLICATE_MODEL. The model schema must be verified
//     against the chosen model before enabling in production.
//   - mock: deterministic test double that returns the uploaded image unchanged.
//     It is refused unless ALLOW_MOCK_AI_PROVIDER=true (local tests only).

import { env } from "./http.ts";
import type { ImageMime, Operation } from "./images.ts";

export type ProviderName = "mock" | "replicate";

export type ProviderResult = {
  bytes: Uint8Array;
  mime: string;
};

export class ProviderError extends Error {
  code: string;
  constructor(code: string) {
    super(code);
    this.name = "ProviderError";
    this.code = code;
  }
}

export function resolveProvider(): ProviderName {
  const provider = env("AI_PROVIDER", "replicate").trim().toLowerCase();
  if (provider === "mock") {
    if (env("ALLOW_MOCK_AI_PROVIDER") !== "true") {
      throw new ProviderError("provider_not_configured");
    }
    return "mock";
  }
  if (provider === "replicate") {
    if (!env("REPLICATE_API_TOKEN").trim() || !env("REPLICATE_MODEL").trim()) {
      throw new ProviderError("provider_not_configured");
    }
    return "replicate";
  }
  throw new ProviderError("provider_not_configured");
}

export async function runProvider(
  provider: ProviderName,
  bytes: Uint8Array,
  mime: ImageMime,
  operation: Operation,
): Promise<ProviderResult> {
  if (provider === "mock") {
    // Test double: exercises the full pipeline without calling a third party.
    // Never enabled unless ALLOW_MOCK_AI_PROVIDER=true (checked in resolveProvider).
    return { bytes, mime };
  }
  if (provider === "replicate") return runReplicate(bytes, mime, operation);
  throw new ProviderError("provider_not_configured");
}

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch {
    throw new ProviderError("provider_unreachable");
  } finally {
    clearTimeout(timer);
  }
}

type ReplicatePrediction = {
  status?: string;
  output?: unknown;
  urls?: { get?: string };
};

async function runReplicate(
  bytes: Uint8Array,
  mime: ImageMime,
  operation: Operation,
): Promise<ProviderResult> {
  const token = env("REPLICATE_API_TOKEN").trim();
  const model = env("REPLICATE_MODEL").trim();
  const input = {
    image: `data:${mime};base64,${toBase64(bytes)}`,
    scale: operation === "upscale_4x" ? 4 : 2,
  };
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
    Prefer: "wait=55",
  };

  // "owner/name:version" uses the predictions endpoint; "owner/name" uses the
  // model-specific predictions endpoint.
  const createUrl = model.includes(":")
    ? "https://api.replicate.com/v1/predictions"
    : `https://api.replicate.com/v1/models/${model}/predictions`;
  const createBody = model.includes(":")
    ? { version: model.split(":")[1], input }
    : { input };

  const createRes = await fetchWithTimeout(
    createUrl,
    { method: "POST", headers, body: JSON.stringify(createBody) },
    60_000,
  );
  if (!createRes.ok) {
    console.error(`replicate create failed: http_${createRes.status}`);
    throw new ProviderError(
      createRes.status === 429 ? "provider_rate_limited" : "provider_rejected",
    );
  }
  let prediction = (await createRes.json()) as ReplicatePrediction;
  const deadline = Date.now() + 70_000;

  while (
    prediction.status !== "succeeded" &&
    prediction.status !== "failed" &&
    prediction.status !== "canceled"
  ) {
    if (Date.now() > deadline) throw new ProviderError("provider_timeout");
    const getUrl =
      typeof prediction.urls?.get === "string" ? prediction.urls.get : null;
    if (!getUrl || !getUrl.startsWith("https://api.replicate.com/")) {
      throw new ProviderError("provider_bad_response");
    }
    await sleep(1500);
    const pollRes = await fetchWithTimeout(
      getUrl,
      { headers: { Authorization: `Bearer ${token}` } },
      15_000,
    );
    if (!pollRes.ok) {
      console.error(`replicate poll failed: http_${pollRes.status}`);
      throw new ProviderError("provider_poll_failed");
    }
    prediction = (await pollRes.json()) as ReplicatePrediction;
  }

  if (prediction.status !== "succeeded") {
    throw new ProviderError("provider_failed");
  }

  let output: unknown = prediction.output;
  if (Array.isArray(output)) output = output[0];
  if (typeof output !== "string" || !/^https?:\/\//i.test(output)) {
    throw new ProviderError("provider_bad_output");
  }

  const outputRes = await fetchWithTimeout(output, {}, 30_000);
  if (!outputRes.ok) {
    console.error(`replicate output fetch failed: http_${outputRes.status}`);
    throw new ProviderError("provider_download_failed");
  }
  const contentLength = Number(outputRes.headers.get("content-length") ?? "0");
  if (contentLength > 30 * 1024 * 1024) {
    throw new ProviderError("provider_result_too_large");
  }
  const resultBytes = new Uint8Array(await outputRes.arrayBuffer());
  if (resultBytes.byteLength > 30 * 1024 * 1024) {
    throw new ProviderError("provider_result_too_large");
  }
  const contentType = (outputRes.headers.get("content-type") ?? "image/png")
    .split(";")[0]
    .trim();
  return { bytes: resultBytes, mime: contentType };
}
