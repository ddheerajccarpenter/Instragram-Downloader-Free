import { useMemo, useState, type ChangeEvent } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { motion, useReducedMotion } from 'motion/react';
import {
  Activity,
  ArrowLeft,
  Download,
  ImagePlus,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import {
  AdminApiError,
  deleteImageJob,
  getSignedJobUrl,
  listAuditLogs,
  listCleanupRuns,
  listImageJobs,
  triggerCleanupNow,
  uploadImageJob,
  type AdminJob,
} from '../../services/admin';
import { Button } from '../../components/Button';
import { NotFoundPage } from '../../app/NotFoundPage';

type Tab = 'enhancer' | 'operations';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function AdminWorkspace() {
  const { user, authReady, account, accountLoading } = useAuth();
  const reduce = useReducedMotion();
  const queryClient = useQueryClient();

  const [tab, setTab] = useState<Tab>('enhancer');
  const [operation, setOperation] = useState<'upscale_2x' | 'upscale_4x'>('upscale_2x');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<{
    job: AdminJob;
    sourceUrl: string;
    resultUrl: string;
  } | null>(null);
  const [comparePos, setComparePos] = useState(50);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const authorized = Boolean(user && account?.is_admin);

  const jobsQuery = useQuery({
    queryKey: ['admin-jobs'],
    enabled: authorized,
    queryFn: listImageJobs,
    retry: false,
  });

  const runsQuery = useQuery({
    queryKey: ['admin-cleanup-runs'],
    enabled: authorized && tab === 'operations',
    queryFn: listCleanupRuns,
    retry: false,
  });

  const auditQuery = useQuery({
    queryKey: ['admin-audit-logs'],
    enabled: authorized && tab === 'operations',
    queryFn: listAuditLogs,
    retry: false,
  });

  const uploadMutation = useMutation({
    mutationFn: () => {
      if (!selectedFile) throw new Error('Select an image first.');
      return uploadImageJob(selectedFile, operation);
    },
    onSuccess: (data) => {
      setPreview(data);
      setComparePos(50);
      setSelectedFile(null);
      setError(null);
      setNotice('Image enhanced successfully. Signed URLs expire in 5 minutes.');
      void queryClient.invalidateQueries({ queryKey: ['admin-jobs'] });
    },
    onError: (err) => {
      setNotice(null);
      if (err instanceof AdminApiError && err.code === 'mfa_required') {
        setError('Multi-factor authentication is required for this workspace.');
      } else {
        setError(err instanceof Error ? err.message : 'Enhancement failed.');
      }
    },
  });

  const deleteMutation = useMutation({
    mutationFn: deleteImageJob,
    onSuccess: (_res, deletedId) => {
      if (preview?.job.id === deletedId) setPreview(null);
      setNotice('Job and stored files deleted.');
      void queryClient.invalidateQueries({ queryKey: ['admin-jobs'] });
    },
    onError: (err) => setError(err instanceof Error ? err.message : 'Delete failed.'),
  });

  const cleanupMutation = useMutation({
    mutationFn: triggerCleanupNow,
    onSuccess: (res) => {
      setNotice(
        `Cleanup finished: ${res.deleted_items} items, ${res.deleted_events} events, ${res.expired_jobs} jobs expired.`,
      );
      void queryClient.invalidateQueries({ queryKey: ['admin-cleanup-runs'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-audit-logs'] });
    },
    onError: (err) => setError(err instanceof Error ? err.message : 'Cleanup failed.'),
  });

  const localError = useMemo(() => {
    const qErr = jobsQuery.error;
    if (qErr instanceof AdminApiError && qErr.code === 'mfa_required') {
      return 'Multi-factor authentication (MFA) is required before accessing protected tools.';
    }
    if (qErr instanceof AdminApiError && qErr.status === 403) {
      return 'Access denied by server authorization.';
    }
    return null;
  }, [jobsQuery.error]);

  // Wait cleanly while auth & role check complete.
  if (!authReady || (user && accountLoading)) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg)] text-sm text-[var(--ink-muted)]">
        Checking access...
      </div>
    );
  }

  // Never reveal the route's purpose to guests or ordinary accounts.
  if (!authorized) {
    return <NotFoundPage />;
  }

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    setError(null);
    const file = event.target.files?.[0] ?? null;
    if (!file) {
      setSelectedFile(null);
      return;
    }
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setError('Only PNG, JPEG, and WebP images are supported.');
      setSelectedFile(null);
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError('Maximum upload size is 10 MB.');
      setSelectedFile(null);
      return;
    }
    setSelectedFile(file);
  };

  const openJobPreview = async (job: AdminJob) => {
    setError(null);
    try {
      const [sourceUrl, resultUrl] = await Promise.all([
        getSignedJobUrl(job.id, 'source'),
        getSignedJobUrl(job.id, 'result'),
      ]);
      setPreview({ job, sourceUrl, resultUrl });
      setComparePos(50);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load signed image URLs.');
    }
  };

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--ink)]">
      <header className="border-b bg-[var(--bg)]">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-4">
          <div className="flex items-center gap-3">
            <Link
              to="/"
              className="press-scale inline-flex h-8 items-center gap-1.5 rounded-[6px] px-2 text-xs text-[var(--ink-muted)] hover-surface"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Clipboard</span>
            </Link>
            <span className="h-4 w-px bg-[var(--border)]" />
            <span className="inline-flex items-center gap-1.5 text-sm font-semibold">
              <ShieldCheck className="h-4 w-4 text-[var(--live)]" />
              Private Workspace
            </span>
          </div>
          <span className="rounded-full border bg-[var(--surface)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--ink-muted)]">
            {account?.aal === 'aal2' ? 'MFA Verified' : 'MFA Required'}
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-6 px-4 py-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-[8px] border bg-[var(--surface)] p-0.5" role="tablist">
            {(
              [
                { id: 'enhancer', label: 'AI Image Enhancer' },
                { id: 'operations', label: 'Operations & Audit' },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                role="tab"
                type="button"
                aria-selected={tab === item.id}
                onClick={() => setTab(item.id)}
                className={`relative h-8 rounded-[6px] px-3 text-xs font-medium cursor-pointer ${
                  tab === item.id ? 'text-[var(--ink)]' : 'text-[var(--ink-muted)]'
                }`}
              >
                {tab === item.id ? (
                  <motion.span
                    layoutId="admin-tab-pill"
                    transition={{ type: 'spring', duration: 0.4, bounce: 0 }}
                    className="absolute inset-0 rounded-[6px] bg-[var(--elevated)]"
                  />
                ) : null}
                <span className="relative z-10">{item.label}</span>
              </button>
            ))}
          </div>
        </div>

        {localError || error ? (
          <div
            role="alert"
            className="rounded-[8px] border border-[var(--danger)]/30 bg-[var(--danger-bg)] px-4 py-3 text-sm text-[var(--danger)]"
          >
            {localError ?? error}
          </div>
        ) : null}

        {notice ? (
          <div
            role="status"
            className="rounded-[8px] border bg-[var(--surface)] px-4 py-2.5 text-xs text-[var(--live)]"
          >
            {notice}
          </div>
        ) : null}

        {tab === 'enhancer' ? (
          <div className="space-y-6">
            <section className="rounded-[10px] border bg-[var(--surface)] p-5">
              <h1 className="text-base font-semibold">AI Image Enhancer</h1>
              <p className="mt-1 text-xs text-[var(--ink-muted)]">
                Private utility. Uploads are signature-verified, stored privately, and purged automatically after retention.
              </p>

              <div className="mt-4 grid gap-4 sm:grid-cols-[1fr_auto_auto] sm:items-end">
                <div>
                  <label htmlFor="enhancer-file" className="mb-1 block text-xs font-medium text-[var(--ink-muted)]">
                    Image file (PNG, JPEG, WebP · max 10 MB)
                  </label>
                  <input
                    id="enhancer-file"
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleFileChange}
                    className="block w-full rounded-[6px] border bg-[var(--bg)] px-3 py-1.5 text-xs"
                  />
                </div>

                <div>
                  <label htmlFor="enhancer-op" className="mb-1 block text-xs font-medium text-[var(--ink-muted)]">
                    Scale
                  </label>
                  <select
                    id="enhancer-op"
                    value={operation}
                    onChange={(e) => setOperation(e.target.value as 'upscale_2x' | 'upscale_4x')}
                    className="h-9 rounded-[6px] border bg-[var(--bg)] px-3 text-sm"
                  >
                    <option value="upscale_2x">2× Upscale</option>
                    <option value="upscale_4x">4× Upscale</option>
                  </select>
                </div>

                <Button
                  variant="primary"
                  disabled={!selectedFile || uploadMutation.isPending}
                  onClick={() => uploadMutation.mutate()}
                >
                  <ImagePlus className="h-4 w-4" />
                  <span>{uploadMutation.isPending ? 'Processing...' : 'Enhance'}</span>
                </Button>
              </div>
            </section>

            {preview ? (
              <motion.section
                initial={reduce ? { opacity: 0 } : { opacity: 0, y: 8 }}
                animate={reduce ? { opacity: 1 } : { opacity: 1, y: 0 }}
                transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
                className="rounded-[10px] border bg-[var(--surface)] p-5"
              >
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold">Comparison Preview</h2>
                    <p className="text-xs text-[var(--ink-muted)]">
                      {preview.job.operation.replace('_', ' ')} · {preview.job.source_width}×
                      {preview.job.source_height} · Provider: {preview.job.provider}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <a
                      href={preview.resultUrl}
                      download={`enhanced-${preview.job.id}.png`}
                      className="press-scale inline-flex h-8 items-center gap-1.5 rounded-[6px] border bg-[var(--accent)] px-3 text-xs font-medium text-[var(--accent-fg)]"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download
                    </a>
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={() => deleteMutation.mutate(preview.job.id)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Delete files
                    </Button>
                  </div>
                </div>

                <div className="relative aspect-video w-full overflow-hidden rounded-[8px] border bg-[var(--bg)]">
                  <img
                    src={preview.sourceUrl}
                    alt="Original upload"
                    className="h-full w-full object-contain"
                  />
                  <img
                    src={preview.resultUrl}
                    alt="Enhanced result"
                    className="pointer-events-none absolute inset-0 h-full w-full object-contain"
                    style={{ clipPath: `inset(0 ${100 - comparePos}% 0 0)` }}
                  />
                  <div
                    className="pointer-events-none absolute inset-y-0 w-px bg-white/90"
                    style={{ left: `${comparePos}%` }}
                  />
                </div>
                <div className="mt-3 flex items-center gap-3 text-xs text-[var(--ink-muted)]">
                  <span>Enhanced</span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={comparePos}
                    onChange={(e) => setComparePos(Number(e.target.value))}
                    aria-label="Comparison slider"
                    className="flex-1"
                  />
                  <span>Original</span>
                </div>
              </motion.section>
            ) : null}

            <section className="rounded-[10px] border bg-[var(--surface)]">
              <div className="flex items-center justify-between border-b px-5 py-3">
                <h2 className="text-sm font-semibold">Recent Jobs</h2>
                <Button size="sm" variant="ghost" onClick={() => void jobsQuery.refetch()}>
                  <RefreshCw className="h-3.5 w-3.5" />
                </Button>
              </div>
              {jobsQuery.isLoading ? (
                <div className="p-5 text-xs text-[var(--ink-muted)]">Loading jobs...</div>
              ) : (jobsQuery.data?.length ?? 0) === 0 ? (
                <div className="p-5 text-xs text-[var(--ink-muted)]">No image jobs yet.</div>
              ) : (
                <ul className="divide-y text-xs">
                  {jobsQuery.data?.map((job) => (
                    <li key={job.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3">
                      <div className="min-w-0">
                        <span className="font-medium uppercase">{job.status}</span>
                        <span className="mx-2 text-[var(--ink-subtle)]">·</span>
                        <span className="tabular-nums">
                          {job.operation} · {job.source_width}×{job.source_height} · {formatBytes(job.source_bytes)}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {job.has_result && !job.expired ? (
                          <Button size="sm" variant="secondary" onClick={() => void openJobPreview(job)}>
                            View
                          </Button>
                        ) : null}
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={deleteMutation.isPending}
                          onClick={() => deleteMutation.mutate(job.id)}
                          aria-label="Delete job"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        ) : (
          <div className="space-y-6">
            <section className="rounded-[10px] border bg-[var(--surface)]">
              <div className="flex items-center justify-between border-b px-5 py-3">
                <div className="flex items-center gap-2">
                  <Activity className="h-4 w-4 text-[var(--ink-muted)]" />
                  <h2 className="text-sm font-semibold">Cleanup Runs</h2>
                </div>
                <Button
                  size="sm"
                  variant="primary"
                  disabled={cleanupMutation.isPending}
                  onClick={() => cleanupMutation.mutate()}
                >
                  {cleanupMutation.isPending ? 'Running...' : 'Run cleanup now'}
                </Button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b text-[var(--ink-muted)]">
                    <tr>
                      <th className="px-4 py-2 font-medium">Started</th>
                      <th className="px-4 py-2 font-medium">Trigger</th>
                      <th className="px-4 py-2 font-medium">Status</th>
                      <th className="px-4 py-2 font-medium">Deleted Items</th>
                      <th className="px-4 py-2 font-medium">Files Purged</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y tabular-nums">
                    {(runsQuery.data ?? []).map((run) => (
                      <tr key={run.id}>
                        <td className="px-4 py-2">{new Date(run.started_at).toLocaleString()}</td>
                        <td className="px-4 py-2">{run.trigger_source}</td>
                        <td className="px-4 py-2">{run.status}</td>
                        <td className="px-4 py-2">{run.deleted_items}</td>
                        <td className="px-4 py-2">{run.deleted_files}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="rounded-[10px] border bg-[var(--surface)]">
              <div className="border-b px-5 py-3">
                <h2 className="text-sm font-semibold">Audit Log (Metadata Only)</h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b text-[var(--ink-muted)]">
                    <tr>
                      <th className="px-4 py-2 font-medium">Time</th>
                      <th className="px-4 py-2 font-medium">Action</th>
                      <th className="px-4 py-2 font-medium">Result</th>
                      <th className="px-4 py-2 font-medium">Target</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y tabular-nums">
                    {(auditQuery.data ?? []).map((log) => (
                      <tr key={log.id}>
                        <td className="px-4 py-2">{new Date(log.created_at).toLocaleString()}</td>
                        <td className="px-4 py-2 font-mono">{log.action}</td>
                        <td className="px-4 py-2">{log.result}</td>
                        <td className="px-4 py-2 font-mono">{log.target_id ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
