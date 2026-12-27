import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'motion/react';
import { Download, LogIn, Trash2 } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { deleteSavedMedia, listSavedMedia, signSavedMediaUrl } from '../../services/instavault';
import { downloadSingleFile } from '../../lib/downloader';
import { Seo } from '../../components/Seo';
import { Surface } from '../../components/Surface';
import { toast } from '../../components/liquid-glass/glass-toast';
import { Button } from '../../components/Button';
import { SavedMediaSkeleton } from '../../components/Skeleton';
import { PageTransition } from '../../components/PageTransition';

const EASE_OUT = [0.23, 1, 0.32, 1] as const;

export function SavedMediaPage() {
  const { user, authReady } = useAuth();
  const queryClient = useQueryClient();

  const savedQuery = useQuery({
    queryKey: ['iv-saved-media', user?.uid],
    enabled: Boolean(user),
    queryFn: listSavedMedia,
  });

  const deleteMutation = useMutation({
    mutationFn: deleteSavedMedia,
    onSuccess: () => {
      toast('Removed from cloud storage');
      void queryClient.invalidateQueries({ queryKey: ['iv-saved-media', user?.uid] });
    },
  });

  const handleDownload = async (id: string, filename: string) => {
    const signedUrl = await signSavedMediaUrl(id);
    await downloadSingleFile({ id, url: signedUrl, filename });
    toast(`Downloaded ${filename}`);
  };

  const items = savedQuery.data ?? [];
  const storageStats = useMemo(() => {
    const totalBytes = items.reduce((sum, item) => sum + item.byte_size, 0);
    const pngBytes = items.filter((i) => i.mime_type === 'image/png').reduce((s, i) => s + i.byte_size, 0);
    const jpgBytes = items.filter((i) => i.mime_type === 'image/jpeg').reduce((s, i) => s + i.byte_size, 0);
    const webpBytes = items.filter((i) => i.mime_type === 'image/webp').reduce((s, i) => s + i.byte_size, 0);
    return { totalBytes, pngBytes, jpgBytes, webpBytes };
  }, [items]);

  if (!authReady) {
    return (
      <div className="space-y-6">
        <h1 className="text-xl font-semibold tracking-tight">Saved Media</h1>
        <SavedMediaSkeleton rows={3} />
      </div>
    );
  }

  if (!user) {
    return (
      <PageTransition>
        <Seo route="saved" />
        <div className="space-y-4">
          <h1 className="text-balance text-xl font-semibold">Saved Media</h1>
          <Surface className="px-6 py-12 text-center">
            <p className="text-sm font-medium">Optional cloud backup</p>
            <p className="mx-auto mt-1 max-w-md text-xs text-[var(--ink-muted)]">
              Local downloads work without an account. Sign in with Google only if you want private cloud copies in Supabase Storage.
            </p>
            <Button asChild size="sm" variant="primary" className="mt-4">
              <Link to="/login">
                <LogIn className="h-3.5 w-3.5" />
                Sign in with Google
              </Link>
            </Button>
          </Surface>
        </div>
      </PageTransition>
    );
  }

  const quotaBytes = 100 * 1024 * 1024;
  const pct = (n: number) => Math.min(100, (n / quotaBytes) * 100);

  return (
    <PageTransition>
      <Seo route="saved" />
      <div className="space-y-6">
        <div>
          <h1 className="text-balance text-xl font-semibold">Saved Media</h1>
          <p className="mt-1 text-sm text-[var(--ink-muted)]">
            Private cloud copies stored strictly for your Google account.
          </p>
        </div>

        {/* Storage meter bar (DesignBookmark storage-meter inspired) */}
        {items.length > 0 ? (
          <Surface className="space-y-2.5 p-4">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[var(--ink)]">Storage usage</span>
              <span className="tabular-nums text-[var(--ink-muted)]">
                {(storageStats.totalBytes / (1024 * 1024)).toFixed(2)} MB / 100 MB
              </span>
            </div>
            <div className="flex h-2 w-full overflow-hidden rounded-full bg-[var(--elevated)]">
              <motion.div
                className="h-full bg-[var(--ink)]"
                animate={{ width: `${pct(storageStats.pngBytes)}%` }}
                transition={{ duration: 0.3, ease: EASE_OUT }}
              />
              <motion.div
                className="h-full bg-[var(--ink-muted)]"
                animate={{ width: `${pct(storageStats.jpgBytes)}%` }}
                transition={{ duration: 0.3, ease: EASE_OUT }}
              />
              <motion.div
                className="h-full bg-[var(--focus)]"
                animate={{ width: `${pct(storageStats.webpBytes)}%` }}
                transition={{ duration: 0.3, ease: EASE_OUT }}
              />
            </div>
            <div className="flex flex-wrap gap-4 text-[11px] text-[var(--ink-subtle)]">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[var(--ink)]" /> PNG
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[var(--ink-muted)]" /> JPEG
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[var(--focus)]" /> WebP
              </span>
            </div>
          </Surface>
        ) : null}

        {savedQuery.isLoading ? (
          <SavedMediaSkeleton rows={3} />
        ) : savedQuery.isError ? (
          <Surface className="p-6 text-center text-sm text-[var(--danger)]">
            {savedQuery.error instanceof Error ? savedQuery.error.message : 'Unable to load saved media.'}
          </Surface>
        ) : items.length === 0 ? (
          <Surface className="px-6 py-12 text-center text-sm text-[var(--ink-muted)]">
            No images saved to the cloud yet.
          </Surface>
        ) : (
          <Surface className="divide-y overflow-hidden">
            <AnimatePresence initial={false}>
              {items.map((item) => (
                <motion.div
                  key={item.id}
                  layout
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.98 }}
                  transition={{ duration: 0.16, ease: EASE_OUT }}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-5"
                >
                  <div className="min-w-0 flex-1">
                    <p
                      className="truncate font-mono text-xs font-medium text-[var(--ink)] [overflow-wrap:anywhere]"
                      title={item.filename}
                    >
                      {item.filename}
                    </p>
                    <p className="mt-0.5 tabular-nums text-[11px] text-[var(--ink-subtle)]">
                      {item.kind} · {item.width ?? '?'}×{item.height ?? '?'} ·{' '}
                      {(item.byte_size / 1024).toFixed(0)} KB ·{' '}
                      {new Date(item.created_at).toLocaleDateString()}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => void handleDownload(item.id, item.filename)}
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="px-2"
                      aria-label="Delete saved image"
                      onClick={() => deleteMutation.mutate(item.id)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </motion.div>
              ))}
            </AnimatePresence>
          </Surface>
        )}
      </div>
    </PageTransition>
  );
}
