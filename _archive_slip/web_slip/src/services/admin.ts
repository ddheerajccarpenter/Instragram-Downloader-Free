// Isolated administrator API client.
// Imported strictly inside the lazily loaded `/dheerajcarpentercreatedadmin` module.
// Every call is independently verified server-side (RS256 Firebase JWT + MFA + role).

import { z } from 'zod';
import { edgeFunctionUrl } from '../lib/supabase';
import { getFirebaseIdToken } from '../lib/firebase';

export const AdminJobSchema = z.object({
  id: z.string().uuid(),
  operation: z.enum(['upscale_2x', 'upscale_4x']),
  provider: z.string(),
  status: z.enum(['queued', 'processing', 'succeeded', 'failed', 'deleted', 'expired']),
  source_mime: z.string(),
  source_bytes: z.number(),
  source_width: z.number(),
  source_height: z.number(),
  result_bytes: z.number().nullable(),
  error_code: z.string().nullable(),
  created_at: z.string(),
  started_at: z.string().nullable(),
  finished_at: z.string().nullable(),
  expires_at: z.string(),
  deleted_at: z.string().nullable(),
  files_purged: z.boolean(),
  has_result: z.boolean(),
  expired: z.boolean().optional(),
});

export const CleanupRunSchema = z.object({
  id: z.number(),
  started_at: z.string(),
  finished_at: z.string().nullable(),
  status: z.string(),
  trigger_source: z.string(),
  deleted_items: z.number(),
  deleted_events: z.number(),
  expired_jobs: z.number(),
  deleted_files: z.number(),
  error_code: z.string().nullable(),
});

export const AuditLogSchema = z.object({
  id: z.number(),
  admin_id: z.string().nullable(),
  action: z.string(),
  target_type: z.string().nullable(),
  target_id: z.string().nullable(),
  result: z.string(),
  metadata: z.record(z.string(), z.unknown()),
  created_at: z.string(),
});

export type AdminJob = z.infer<typeof AdminJobSchema>;
export type CleanupRun = z.infer<typeof CleanupRunSchema>;
export type AuditLog = z.infer<typeof AuditLogSchema>;

export class AdminApiError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string) {
    super(code);
    this.name = 'AdminApiError';
    this.status = status;
    this.code = code;
  }
}

async function callAdmin(
  action: string,
  init: { body?: Record<string, unknown>; formData?: FormData } = {},
): Promise<any> {
  const token = await getFirebaseIdToken(false);
  if (!token) throw new AdminApiError(401, 'missing_token');

  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
  };
  let body: BodyInit;
  if (init.formData) {
    body = init.formData;
  } else {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(init.body ?? {});
  }

  const res = await fetch(edgeFunctionUrl('admin-image-enhancer', action), {
    method: 'POST',
    headers,
    body,
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.ok) {
    const code = typeof data?.error === 'string' ? data.error : `http_${res.status}`;
    throw new AdminApiError(res.status, code);
  }
  return data;
}

export async function listImageJobs(): Promise<AdminJob[]> {
  const data = await callAdmin('list');
  return z.array(AdminJobSchema).parse(data.jobs ?? []);
}

export async function uploadImageJob(
  file: File,
  operation: 'upscale_2x' | 'upscale_4x',
): Promise<{ job: AdminJob; sourceUrl: string; resultUrl: string }> {
  const formData = new FormData();
  formData.append('operation', operation);
  formData.append('file', file);
  const data = await callAdmin('upload', { formData });
  return {
    job: AdminJobSchema.parse(data.job),
    sourceUrl: String(data.source_url),
    resultUrl: String(data.result_url),
  };
}

export async function getSignedJobUrl(
  jobId: string,
  kind: 'source' | 'result',
): Promise<string> {
  const data = await callAdmin(kind === 'result' ? 'result-url' : 'source-url', {
    body: { job_id: jobId },
  });
  return String(data.url);
}

export async function deleteImageJob(jobId: string): Promise<void> {
  await callAdmin('delete', { body: { job_id: jobId } });
}

export async function listCleanupRuns(): Promise<CleanupRun[]> {
  const data = await callAdmin('list-runs', { body: { limit: 20 } });
  return z.array(CleanupRunSchema).parse(data.runs ?? []);
}

export async function listAuditLogs(): Promise<AuditLog[]> {
  const data = await callAdmin('list-audit', { body: { limit: 50 } });
  return z.array(AuditLogSchema).parse(data.logs ?? []);
}

export async function triggerCleanupNow(): Promise<{
  deleted_items: number;
  deleted_events: number;
  expired_jobs: number;
}> {
  const data = await callAdmin('run-cleanup');
  return {
    deleted_items: Number(data.deleted_items ?? 0),
    deleted_events: Number(data.deleted_events ?? 0),
    expired_jobs: Number(data.expired_jobs ?? 0),
  };
}
