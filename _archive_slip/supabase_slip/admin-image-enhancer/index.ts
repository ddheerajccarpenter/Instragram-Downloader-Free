// Slip — administrator-only AI Image Enhancer Edge Function.
//
// Every action is POST. Authentication:
//   - action=sweep: shared cron secret (pg_cron -> pg_net). No user token.
//   - all other actions: administrator Firebase ID token with MFA completed.
//     The token is verified cryptographically (RS256 via Google JWKS), then
//     Postgres re-checks the administrator role (private.admin_context_ok).
//
// Actions (query string `?action=...`):
//   upload      multipart/form-data: file, operation (upscale_2x | upscale_4x)
//   list        list the caller's own image jobs
//   status      one job: { job_id }
//   result-url  short-lived signed URL for a succeeded job: { job_id }
//   source-url  short-lived signed URL for the original: { job_id }
//   delete      delete one job + its stored files: { job_id }
//   list-runs   recent cleanup runs
//   list-audit  recent administrator audit entries
//   run-cleanup trigger clipboard expiration + job expiry cleanup now
//   sweep       (cron secret) purge expired/deleted job files from storage

import {
  HttpError,
  env,
  errorResponse,
  handleFunctionError,
  isUuid,
  jsonResponse,
  originAllowed,
  preflightResponse,
  readJsonObject,
} from "../_shared/http.ts";
import { type AdminContext, requireCronSecret, rpc, verifyAdmin } from "../_shared/supa.ts";
import { storageDelete, storageSign, storageUpload } from "../_shared/storage.ts";
import {
  MAX_RESULT_BYTES,
  MAX_SOURCE_BYTES,
  type Operation,
  detectImage,
  validateForOperation,
} from "../_shared/images.ts";
import { ProviderError, resolveProvider, runProvider } from "../_shared/provider.ts";

const SIGNED_URL_TTL_SECONDS = 300;

const ERROR_STATUS: Record<string, number> = {
  forbidden: 403,
  not_found: 404,
  invalid_job_id: 400,
  invalid_operation: 422,
  invalid_mime: 422,
  invalid_size: 422,
  invalid_dimensions: 422,
  image_too_large_for_operation: 422,
  job_id_conflict: 409,
  quota_exceeded: 429,
  too_many_active_jobs: 429,
  provider_not_configured: 503,
};

function statusFor(code: string): number {
  return ERROR_STATUS[code] ?? 400;
}

type Job = Record<string, unknown> & {
  id: string;
  status: string;
  expires_at: string;
  provider: string;
};

function withExpired(job: Job): Job & { expired: boolean } {
  const expiresAt = Date.parse(job.expires_at);
  return { ...job, expired: Number.isFinite(expiresAt) && expiresAt <= Date.now() };
}

function jsonBody(
  body: unknown,
  status: number,
  origin: string | null,
): Response {
  return jsonResponse(body, { status, origin });
}

async function markJobFailed(jobId: string, code: string): Promise<void> {
  try {
    await rpc("service_update_image_job", {
      p_job_id: jobId,
      p_status: "failed",
      p_error_code: code,
    });
  } catch {
    // Best effort: the retention sweep will still expire the job.
  }
}

async function handleUpload(
  req: Request,
  ctx: AdminContext,
  origin: string | null,
): Promise<Response> {
  const contentType = req.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().startsWith("multipart/form-data")) {
    throw new HttpError(415, "invalid_content_type");
  }

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    throw new HttpError(400, "invalid_form");
  }

  const operation = String(form.get("operation") ?? "");
  if (operation !== "upscale_2x" && operation !== "upscale_4x") {
    throw new HttpError(422, "invalid_operation");
  }
  const file = form.get("file");
  if (!(file instanceof File)) throw new HttpError(400, "missing_file");
  if (file.size === 0) throw new HttpError(422, "empty_file");
  if (file.size > MAX_SOURCE_BYTES) throw new HttpError(413, "file_too_large");

  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.byteLength > MAX_SOURCE_BYTES) {
    throw new HttpError(413, "file_too_large");
  }
  const info = detectImage(bytes);
  if (!info) throw new HttpError(415, "unsupported_image");
  const dimensionError = validateForOperation(
    info.width,
    info.height,
    operation as Operation,
  );
  if (dimensionError) throw new HttpError(422, dimensionError);

  let provider;
  try {
    provider = resolveProvider();
  } catch (error) {
    if (error instanceof ProviderError) {
      throw new HttpError(503, error.code);
    }
    throw error;
  }

  const retentionRaw = Number.parseInt(env("IMAGE_JOB_RETENTION_HOURS", "24"), 10);
  const retentionHours = Number.isFinite(retentionRaw) ? retentionRaw : 24;
  const jobId = crypto.randomUUID();

  const created = await rpc("admin_create_image_job", {
    p_admin_id: ctx.userId,
    p_mfa_verified: ctx.mfaVerified,
    p_job_id: jobId,
    p_operation: operation,
    p_provider: provider,
    p_source_mime: info.mime,
    p_source_bytes: bytes.byteLength,
    p_source_width: info.width,
    p_source_height: info.height,
    p_retention_hours: retentionHours,
  });
  if (!created?.ok) {
    const code = typeof created?.error === "string" ? created.error : "job_create_failed";
    throw new HttpError(statusFor(code), code);
  }

  const sourcePath = String(created.source_path);
  try {
    await storageUpload(sourcePath, bytes, info.mime);
  } catch (error) {
    await markJobFailed(jobId, "storage_upload_failed");
    throw error;
  }

  const started = await rpc("service_update_image_job", {
    p_job_id: jobId,
    p_status: "processing",
  });
  if (!started?.ok) {
    await markJobFailed(jobId, "job_state_error");
    throw new HttpError(500, "job_state_error");
  }

  let result;
  try {
    result = await runProvider(provider, bytes, info.mime, operation as Operation);
  } catch (error) {
    const code = error instanceof ProviderError ? error.code : "provider_error";
    await markJobFailed(jobId, code);
    if (code === "provider_result_too_large") {
      throw new HttpError(502, "provider_result_too_large");
    }
    if (code === "provider_rate_limited") {
      throw new HttpError(503, "provider_rate_limited");
    }
    throw new HttpError(502, "provider_failed");
  }

  if (result.bytes.byteLength === 0 || result.bytes.byteLength > MAX_RESULT_BYTES) {
    await markJobFailed(jobId, "provider_result_too_large");
    throw new HttpError(502, "provider_result_too_large");
  }
  const resultInfo = detectImage(result.bytes);
  if (!resultInfo) {
    await markJobFailed(jobId, "provider_result_invalid");
    throw new HttpError(502, "provider_result_invalid");
  }

  const resultPath = `${ctx.userId}/${jobId}/result`;
  try {
    await storageUpload(resultPath, result.bytes, resultInfo.mime);
  } catch (error) {
    await markJobFailed(jobId, "storage_result_upload_failed");
    throw error;
  }

  const finished = await rpc("service_update_image_job", {
    p_job_id: jobId,
    p_status: "succeeded",
    p_result_bytes: result.bytes.byteLength,
  });
  if (!finished?.ok) {
    await markJobFailed(jobId, "job_state_error");
    throw new HttpError(500, "job_state_error");
  }

  const [resultUrl, sourceUrl] = await Promise.all([
    storageSign(resultPath, SIGNED_URL_TTL_SECONDS),
    storageSign(sourcePath, SIGNED_URL_TTL_SECONDS),
  ]);

  return jsonBody(
    {
      ok: true,
      job: withExpired(finished.job as Job),
      source_url: sourceUrl,
      result_url: resultUrl,
      expires_in: SIGNED_URL_TTL_SECONDS,
      provider,
    },
    200,
    origin,
  );
}

async function handleList(
  ctx: AdminContext,
  origin: string | null,
): Promise<Response> {
  const listed = await rpc("admin_list_image_jobs", {
    p_admin_id: ctx.userId,
    p_mfa_verified: ctx.mfaVerified,
  });
  if (!listed?.ok) {
    const code = listed?.error ?? "forbidden";
    throw new HttpError(statusFor(code), code);
  }
  const audit = await rpc("admin_audit_action", {
    p_admin_id: ctx.userId,
    p_mfa_verified: ctx.mfaVerified,
    p_action: "image_jobs_listed",
    p_job_id: null,
  });
  if (!audit?.ok) throw new HttpError(403, "forbidden");
  const jobs = (listed.jobs as Job[]).map(withExpired);
  return jsonBody({ ok: true, jobs }, 200, origin);
}

async function handleGet(
  body: Record<string, unknown>,
  ctx: AdminContext,
  origin: string | null,
): Promise<Response> {
  const jobId = body.job_id ?? body.id;
  if (!isUuid(jobId)) throw new HttpError(400, "invalid_job_id");
  const got = await rpc("admin_get_image_job", {
    p_admin_id: ctx.userId,
    p_mfa_verified: ctx.mfaVerified,
    p_job_id: jobId,
  });
  if (!got?.ok) {
    const code = got?.error ?? "not_found";
    throw new HttpError(statusFor(code), code);
  }
  return jsonBody({ ok: true, job: withExpired(got.job as Job) }, 200, origin);
}

async function handleSignedUrl(
  kind: "source" | "result",
  body: Record<string, unknown>,
  ctx: AdminContext,
  origin: string | null,
): Promise<Response> {
  const jobId = body.job_id ?? body.id;
  if (!isUuid(jobId)) throw new HttpError(400, "invalid_job_id");
  const got = await rpc("admin_get_image_job", {
    p_admin_id: ctx.userId,
    p_mfa_verified: ctx.mfaVerified,
    p_job_id: jobId,
  });
  if (!got?.ok) {
    const code = got?.error ?? "not_found";
    throw new HttpError(statusFor(code), code);
  }
  const job = got.job as Job;
  const expiresAt = Date.parse(job.expires_at);
  if (Number.isFinite(expiresAt) && expiresAt <= Date.now()) {
    throw new HttpError(410, "job_expired");
  }
  if (kind === "result") {
    if (job.status === "failed") throw new HttpError(409, "job_failed");
    if (job.status !== "succeeded" || typeof got.result_path !== "string") {
      throw new HttpError(409, "job_not_ready");
    }
  }
  const path = kind === "result" ? got.result_path : got.source_path;
  if (typeof path !== "string" || path.length === 0) {
    throw new HttpError(409, "job_not_ready");
  }
  const url = await storageSign(path, SIGNED_URL_TTL_SECONDS);
  const audit = await rpc("admin_audit_action", {
    p_admin_id: ctx.userId,
    p_mfa_verified: ctx.mfaVerified,
    p_action: kind === "result" ? "image_result_url" : "image_source_url",
    p_job_id: jobId,
  });
  if (!audit?.ok) throw new HttpError(403, "forbidden");
  return jsonBody(
    { ok: true, url, expires_in: SIGNED_URL_TTL_SECONDS, job: withExpired(job) },
    200,
    origin,
  );
}

async function handleDelete(
  body: Record<string, unknown>,
  ctx: AdminContext,
  origin: string | null,
): Promise<Response> {
  const jobId = body.job_id ?? body.id;
  if (!isUuid(jobId)) throw new HttpError(400, "invalid_job_id");
  const deleted = await rpc("admin_delete_image_job", {
    p_admin_id: ctx.userId,
    p_mfa_verified: ctx.mfaVerified,
    p_job_id: jobId,
  });
  if (!deleted?.ok) {
    const code = deleted?.error ?? "not_found";
    throw new HttpError(statusFor(code), code);
  }
  const paths: string[] = [];
  if (typeof deleted.source_path === "string") paths.push(deleted.source_path);
  if (typeof deleted.result_path === "string") paths.push(deleted.result_path);
  try {
    await storageDelete(paths);
  } catch {
    // Job row is marked deleted; the retention sweep will purge leftover files.
    throw new HttpError(502, "storage_delete_failed");
  }
  await rpc("service_mark_image_files_purged", { p_job_ids: [jobId] });
  return jsonBody(
    { ok: true, job_id: jobId, deleted: true, files_purged: true },
    200,
    origin,
  );
}

async function handleListRuns(
  body: Record<string, unknown>,
  ctx: AdminContext,
  origin: string | null,
): Promise<Response> {
  const limit = Number.isInteger(body.limit) ? body.limit : 20;
  const listed = await rpc("admin_list_cleanup_runs", {
    p_admin_id: ctx.userId,
    p_mfa_verified: ctx.mfaVerified,
    p_limit: limit,
  });
  if (!listed?.ok) {
    const code = listed?.error ?? "forbidden";
    throw new HttpError(statusFor(code), code);
  }
  return jsonBody({ ok: true, runs: listed.runs }, 200, origin);
}

async function handleListAudit(
  body: Record<string, unknown>,
  ctx: AdminContext,
  origin: string | null,
): Promise<Response> {
  const limit = Number.isInteger(body.limit) ? body.limit : 50;
  const listed = await rpc("admin_list_audit_logs", {
    p_admin_id: ctx.userId,
    p_mfa_verified: ctx.mfaVerified,
    p_limit: limit,
  });
  if (!listed?.ok) {
    const code = listed?.error ?? "forbidden";
    throw new HttpError(statusFor(code), code);
  }
  return jsonBody({ ok: true, logs: listed.logs }, 200, origin);
}

async function handleRunCleanup(
  ctx: AdminContext,
  origin: string | null,
): Promise<Response> {
  const result = await rpc("admin_run_cleanup", {
    p_admin_id: ctx.userId,
    p_mfa_verified: ctx.mfaVerified,
  });
  if (!result?.ok) {
    const code = result?.error ?? "forbidden";
    throw new HttpError(statusFor(code), code);
  }
  return jsonBody(result, 200, origin);
}

/**
 * Physically remove stored files for deleted/expired image jobs. Runs from
 * pg_cron (via pg_net with the cron secret) and can be called manually.
 */
async function runStorageSweep(): Promise<Record<string, unknown>> {
  const begin = await rpc("service_begin_storage_sweep", {});
  if (!begin?.ok) throw new HttpError(500, "sweep_failed");
  const runId = begin.run_id as number;
  const jobs = (begin.jobs ?? []) as Array<{
    id: string;
    source_path: string;
    result_path: string | null;
  }>;

  const purged: string[] = [];
  const failed: string[] = [];
  let deletedFiles = 0;

  for (const job of jobs) {
    const paths = [job.source_path, job.result_path].filter(
      (value): value is string => typeof value === "string" && value.length > 0,
    );
    try {
      deletedFiles += await storageDelete(paths);
      purged.push(job.id);
    } catch {
      failed.push(job.id);
    }
  }

  const finish = await rpc("service_finish_storage_sweep", {
    p_run_id: runId,
    p_purged_job_ids: purged,
    p_deleted_files: deletedFiles,
    p_failed_job_ids: failed,
    p_error_code: failed.length > 0 ? "partial_failure" : null,
  });
  if (!finish?.ok) throw new HttpError(500, "sweep_finish_failed");

  return {
    ok: true,
    run_id: runId,
    expired_jobs: begin.expired_jobs ?? 0,
    purged_jobs: purged.length,
    failed_jobs: failed.length,
    deleted_files: deletedFiles,
  };
}

Deno.serve(async (req: Request): Promise<Response> => {
  const origin = req.headers.get("origin");

  if (req.method === "OPTIONS") return preflightResponse(req);
  if (!originAllowed(origin)) {
    return errorResponse(403, "origin_not_allowed", origin);
  }
  if (req.method !== "POST") {
    return errorResponse(405, "method_not_allowed", origin);
  }

  const url = new URL(req.url);
  const action = url.searchParams.get("action") ?? "";

  try {
    if (action === "sweep") {
      requireCronSecret(req);
      return jsonBody(await runStorageSweep(), 200, origin);
    }

    const ctx = await verifyAdmin(req, action || "unknown");

    switch (action) {
      case "upload":
        return await handleUpload(req, ctx, origin);
      case "list":
        return await handleList(ctx, origin);
      case "status":
        return await handleGet(await readJsonObject(req), ctx, origin);
      case "result-url":
        return await handleSignedUrl("result", await readJsonObject(req), ctx, origin);
      case "source-url":
        return await handleSignedUrl("source", await readJsonObject(req), ctx, origin);
      case "delete":
        return await handleDelete(await readJsonObject(req), ctx, origin);
      case "list-runs":
        return await handleListRuns(await readJsonObject(req), ctx, origin);
      case "list-audit":
        return await handleListAudit(await readJsonObject(req), ctx, origin);
      case "run-cleanup":
        return await handleRunCleanup(ctx, origin);
      default:
        throw new HttpError(404, "unknown_action");
    }
  } catch (error) {
    return handleFunctionError(error, origin, "admin-image-enhancer");
  }
});
