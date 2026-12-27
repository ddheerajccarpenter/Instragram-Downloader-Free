import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'motion/react';
import { ExternalLink, LogIn, Search, Trash2 } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { clearAllHistory, deleteHistoryEntry, listHistory } from '../../services/instavault';
import { clearLocalHistory, deleteLocalHistory, readLocalHistory } from '../../lib/localHistory';
import { Seo } from '../../components/Seo';
import { Surface } from '../../components/Surface';
import { Input } from '../../components/Input';
import { toast } from '../../components/liquid-glass/glass-toast';
import { Button } from '../../components/Button';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { HistoryListSkeleton } from '../../components/Skeleton';
import { PageTransition } from '../../components/PageTransition';

const EASE_OUT = [0.23, 1, 0.32, 1] as const;

function middleTruncate(text: string, max = 32): string {
  if (text.length <= max) return text;
  const keepStart = Math.ceil((max - 1) * 0.58);
  const keepEnd = max - 1 - keepStart;
  return `${text.slice(0, keepStart)}…${text.slice(-keepEnd)}`;
}

export function HistoryPage() {
  const { user, authReady } = useAuth();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [clearOpen, setClearOpen] = useState(false);

  const queryKey = ['iv-history', user?.uid ?? 'local'];

  const historyQuery = useQuery({
    queryKey,
    enabled: authReady,
    queryFn: () => (user ? listHistory() : Promise.resolve(readLocalHistory())),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) =>
      user ? deleteHistoryEntry(id) : Promise.resolve(deleteLocalHistory(id)),
    onSuccess: () => {
      toast('History item deleted');
      void queryClient.invalidateQueries({ queryKey });
    },
  });

  const clearMutation = useMutation({
    mutationFn: () => (user ? clearAllHistory(user.uid) : Promise.resolve(clearLocalHistory())),
    onSuccess: () => {
      setClearOpen(false);
      toast('History cleared');
      void queryClient.invalidateQueries({ queryKey });
    },
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (historyQuery.data ?? []).filter((entry) => {
      if (!q) return true;
      return (
        entry.title.toLowerCase().includes(q) ||
        (entry.source_url ?? '').toLowerCase().includes(q) ||
        entry.items.some((i) => i.filename.toLowerCase().includes(q))
      );
    });
  }, [historyQuery.data, search]);

  return (
    <PageTransition>
      <Seo route="history" />
      <div className="space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h1 className="text-balance text-xl font-semibold">Download History</h1>
            <p className="mt-1 text-sm text-[var(--ink-muted)]">
              {user
                ? 'Synced to your Google account until you delete records.'
                : 'Stored locally in this browser. Sign in to sync across devices.'}
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {!user ? (
              <Button asChild size="sm" variant="secondary">
                <Link to="/login">
                  <LogIn className="h-3.5 w-3.5" />
                  Sign in to sync
                </Link>
              </Button>
            ) : null}
            {(historyQuery.data?.length ?? 0) > 0 ? (
              <Button size="sm" variant="ghost" onClick={() => setClearOpen(true)}>
                Clear history
              </Button>
            ) : null}
          </div>
        </div>

        <div className="max-w-sm">
          <Input
            type="search"
            clearable
            onClear={() => setSearch('')}
            start={<Search className="h-4 w-4" />}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            enterKeyHint="search"
            placeholder="Search history"
            aria-label="Search history"
          />
        </div>

        {!authReady || historyQuery.isLoading ? (
          <HistoryListSkeleton rows={4} />
        ) : filtered.length === 0 ? (
          <Surface className="px-6 py-12 text-center text-sm text-[var(--ink-muted)]">
            {search ? 'No history records match your search.' : 'No download history yet.'}
          </Surface>
        ) : (
          <div className="space-y-3">
            <AnimatePresence initial={false}>
              {filtered.map((entry) => (
                <motion.div
                  key={entry.id}
                  layout
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6, scale: 0.98 }}
                  transition={{ duration: 0.18, ease: EASE_OUT }}
                >
                  <Surface className="p-4">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2
                            className="min-w-0 truncate text-sm font-medium text-[var(--ink)]"
                            title={entry.title}
                          >
                            {entry.title}
                          </h2>
                          <span className="shrink-0 whitespace-nowrap rounded-md border border-[var(--border)] bg-[var(--elevated)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--ink-muted)]">
                            {entry.status}
                          </span>
                        </div>
                        {entry.source_url ? (
                          <a
                            href={entry.source_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="mt-1 inline-flex max-w-full items-center gap-1 text-xs text-[var(--ink-muted)] transition-colors duration-150 hover:text-[var(--ink)]"
                          >
                            <span className="min-w-0 truncate">{entry.source_url}</span>
                            <ExternalLink className="h-3 w-3 shrink-0" />
                          </a>
                        ) : null}
                        <p className="mt-1.5 tabular-nums text-xs text-[var(--ink-subtle)]">
                          {entry.downloaded_count}/{entry.media_count} downloaded ·{' '}
                          {new Date(entry.created_at).toLocaleString()}
                        </p>
                        {entry.items.length > 0 ? (
                          <div className="mt-2.5 flex flex-wrap gap-1.5">
                            {entry.items.slice(0, 6).map((item) => (
                              <span
                                key={`${entry.id}-${item.index}-${item.filename}`}
                                title={item.filename}
                                className="max-w-full rounded-md border border-[var(--border)] bg-[var(--elevated)] px-2 py-0.5 font-mono text-[11px] text-[var(--ink-muted)]"
                              >
                                <span className="sm:hidden">{middleTruncate(item.filename, 24)}</span>
                                <span className="hidden sm:inline">{middleTruncate(item.filename, 44)}</span>
                              </span>
                            ))}
                            {entry.items.length > 6 ? (
                              <span className="px-1 py-0.5 tabular-nums text-[11px] text-[var(--ink-subtle)]">
                                +{entry.items.length - 6} more
                              </span>
                            ) : null}
                          </div>
                        ) : null}
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5 sm:gap-1">
                        {entry.source_url ? (
                          <Button asChild size="sm" variant="secondary">
                            <Link to={`/downloader?url=${encodeURIComponent(entry.source_url)}`}>
                              Reopen
                            </Link>
                          </Button>
                        ) : null}
                        <Button
                          size="sm"
                          variant="ghost"
                          className="px-2"
                          aria-label="Delete history record"
                          onClick={() => deleteMutation.mutate(entry.id)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  </Surface>
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
        )}

        <ConfirmDialog
          open={clearOpen}
          onClose={() => setClearOpen(false)}
          title="Clear all download history"
          description={
            user
              ? 'This permanently deletes all history records from your cloud account.'
              : 'This clears history saved in this browser. Downloaded image files are not affected.'
          }
        >
          <Button variant="secondary" onClick={() => setClearOpen(false)}>
            Cancel
          </Button>
          <Button
            variant="danger"
            disabled={clearMutation.isPending}
            onClick={() => clearMutation.mutate()}
          >
            {clearMutation.isPending ? 'Clearing...' : 'Clear history'}
          </Button>
        </ConfirmDialog>
      </div>
    </PageTransition>
  );
}
