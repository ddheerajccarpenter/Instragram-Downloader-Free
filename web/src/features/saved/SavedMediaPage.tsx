import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, LogIn, Trash2 } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { deleteSavedMedia, listSavedMedia, signSavedMediaUrl } from '../../services/instavault';
import { downloadSingleFile } from '../../lib/downloader';
import { Button } from '../../components/Button';

export function SavedMediaPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const savedQuery = useQuery({
    queryKey: ['iv-saved-media', user?.uid],
    enabled: Boolean(user),
    queryFn: listSavedMedia,
  });

  const deleteMutation = useMutation({
    mutationFn: deleteSavedMedia,
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['iv-saved-media', user?.uid] }),
  });

  const handleDownload = async (id: string, filename: string) => {
    const signedUrl = await signSavedMediaUrl(id);
    await downloadSingleFile({ id, url: signedUrl, filename });
  };

  if (!user) {
    return (
      <div className="space-y-4">
        <h1 className="text-xl font-semibold tracking-tight">Saved Media</h1>
        <div className="rounded-[10px] border border-dashed bg-[var(--surface)] px-6 py-12 text-center">
          <p className="text-sm font-medium">Optional cloud backup</p>
          <p className="mx-auto mt-1 max-w-md text-xs text-[var(--ink-muted)]">
            Local downloads work without an account. Sign in with Google only if you want to save private copies in Supabase Cloud Storage.
          </p>
          <Link to="/login" className="mt-4 inline-block">
            <Button size="sm" variant="primary">
              <LogIn className="h-3.5 w-3.5" />
              Sign in with Google
            </Button>
          </Link>
        </div>
      </div>
    );
  }

  const items = savedQuery.data ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Saved Media</h1>
        <p className="mt-0.5 text-sm text-[var(--ink-muted)]">
          Optional private cloud copies stored strictly for your Google account.
        </p>
      </div>

      {savedQuery.isLoading ? (
        <div className="h-32 rounded-[10px] border bg-[var(--surface)] animate-pulse" />
      ) : savedQuery.isError ? (
        <div className="rounded-[10px] border border-[var(--danger)]/30 bg-[var(--danger-bg)] p-6 text-center text-sm text-[var(--danger)]">
          {savedQuery.error instanceof Error ? savedQuery.error.message : 'Unable to load saved media.'}
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-[10px] border border-dashed bg-[var(--surface)] px-6 py-12 text-center text-sm text-[var(--ink-muted)]">
          No images saved to the cloud yet.
        </div>
      ) : (
        <ul className="divide-y rounded-[10px] border bg-[var(--surface)]">
          {items.map((item) => (
            <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <div className="min-w-0">
                <p className="truncate font-mono text-xs font-medium">{item.filename}</p>
                <p className="mt-0.5 tabular-nums text-[11px] text-[var(--ink-subtle)]">
                  {item.kind} · {item.width ?? '?'}×{item.height ?? '?'} ·{' '}
                  {(item.byte_size / 1024).toFixed(0)} KB · {new Date(item.created_at).toLocaleDateString()}
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <Button size="sm" variant="secondary" onClick={() => void handleDownload(item.id, item.filename)}>
                  <Download className="h-3.5 w-3.5" />
                  Download
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label="Delete saved image"
                  onClick={() => deleteMutation.mutate(item.id)}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
