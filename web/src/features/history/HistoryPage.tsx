import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ExternalLink, LogIn, Search, Trash2 } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { clearAllHistory, deleteHistoryEntry, listHistory } from '../../services/instavault';
import { clearLocalHistory, deleteLocalHistory, readLocalHistory } from '../../lib/localHistory';
import { Button } from '../../components/Button';
import { ConfirmDialog } from '../../components/ConfirmDialog';

export function HistoryPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [clearOpen, setClearOpen] = useState(false);

  const queryKey = ['iv-history', user?.uid ?? 'local'];

  const historyQuery = useQuery({
    queryKey,
    queryFn: () => (user ? listHistory() : Promise.resolve(readLocalHistory())),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) =>
      user ? deleteHistoryEntry(id) : Promise.resolve(deleteLocalHistory(id)),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey }),
  });

  const clearMutation = useMutation({
    mutationFn: () => (user ? clearAllHistory(user.uid) : Promise.resolve(clearLocalHistory())),
    onSuccess: () => {
      setClearOpen(false);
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
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Download History</h1>
          <p className="mt-0.5 text-sm text-[var(--ink-muted)]">
            {user
              ? 'Synced permanently to your Google account until you delete records.'
              : 'Saved locally in this browser. Sign in optionally to sync across devices.'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {!user ? (
            <Link to="/login">
              <Button size="sm" variant="secondary">
                <LogIn className="h-3.5 w-3.5" />
                Sign in to sync
              </Button>
            </Link>
          ) : null}
          {(historyQuery.data?.length ?? 0) > 0 ? (
            <Button size="sm" variant="ghost" onClick={() => setClearOpen(true)}>
              Clear history
            </Button>
          ) : null}
        </div>
      </div>

      <div className="relative max-w-sm">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ink-subtle)]" />
        <input
          type="search"
          aria-label="Search history"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search titles, URLs, or filenames..."
          className="h-9 w-full rounded-[6px] border bg-[var(--surface)] pl-8 pr-3 text-sm"
        />
      </div>

      {historyQuery.isLoading ? (
        <div className="h-32 rounded-[10px] border bg-[var(--surface)] animate-pulse" />
      ) : filtered.length === 0 ? (
        <div className="rounded-[10px] border border-dashed bg-[var(--surface)] px-6 py-12 text-center text-sm text-[var(--ink-muted)]">
          {search ? 'No history records match your search.' : 'No download history yet.'}
        </div>
      ) : (
        <ul className="space-y-2.5">
          {filtered.map((entry) => (
            <li key={entry.id} className="rounded-[10px] border bg-[var(--surface)] p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="truncate text-sm font-semibold">{entry.title}</h2>
                    <span className="rounded-full bg-[var(--elevated)] px-2 py-0.5 text-[10px] font-medium uppercase text-[var(--ink-muted)]">
                      {entry.status}
                    </span>
                  </div>
                  {entry.source_url ? (
                    <a
                      href={entry.source_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-1 inline-flex items-center gap-1 truncate text-xs text-[var(--ink-muted)] hover:text-[var(--ink)]"
                    >
                      <span className="truncate">{entry.source_url}</span>
                      <ExternalLink className="h-3 w-3 shrink-0" />
                    </a>
                  ) : null}
                  <p className="mt-1.5 tabular-nums text-xs text-[var(--ink-subtle)]">
                    {entry.downloaded_count}/{entry.media_count} downloaded ·{' '}
                    {new Date(entry.created_at).toLocaleString()}
                  </p>
                  {entry.items.length > 0 ? (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {entry.items.slice(0, 6).map((item) => (
                        <span
                          key={item.filename}
                          className="rounded border bg-[var(--bg)] px-2 py-0.5 font-mono text-[10px] text-[var(--ink-muted)]"
                        >
                          {item.filename}
                        </span>
                      ))}
                    </div>
                  ) : null}
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  {entry.source_url ? (
                    <Link to={`/downloader?url=${encodeURIComponent(entry.source_url)}`}>
                      <Button size="sm" variant="secondary">
                        Reopen
                      </Button>
                    </Link>
                  ) : null}
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label="Delete history record"
                    onClick={() => deleteMutation.mutate(entry.id)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      <ConfirmDialog
        open={clearOpen}
        onClose={() => setClearOpen(false)}
        title="Clear all download history?"
        description={
          user
            ? 'This permanently deletes all history records from your cloud account.'
            : 'This clears history saved in this browser. Downloaded image files are not affected.'
        }
      >
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setClearOpen(false)}>
            Cancel
          </Button>
          <Button variant="danger" disabled={clearMutation.isPending} onClick={() => clearMutation.mutate()}>
            {clearMutation.isPending ? 'Clearing...' : 'Clear history'}
          </Button>
        </div>
      </ConfirmDialog>
    </div>
  );
}
