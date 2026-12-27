import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  ClipboardPaste,
  ExternalLink,
  Laptop,
  PauseCircle,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  Smartphone,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import {
  clearClipboardHistory,
  deleteClipboardItem,
  pullClipboardItems,
  pushClipboardEntry,
  subscribeClipboardChanges,
} from '../../services/clipboard';
import {
  formatRelativeTime,
  formatRemaining,
  isExpired,
  looksSensitive,
} from '../../lib/sensitive';
import type { ClipboardItem } from '../../lib/schemas';
import { Button } from '../../components/Button';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { CopyIconSwap } from '../../components/CopyIconSwap';

type FilterKind = 'all' | 'text' | 'url' | 'email';

const FILTERS: Array<{ id: FilterKind; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'text', label: 'Text' },
  { id: 'url', label: 'Links' },
  { id: 'email', label: 'Emails' },
];

export function ClipboardPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const reduce = useReducedMotion();

  const [draft, setDraft] = useState('');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<FilterKind>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'warn' | 'err'; text: string } | null>(null);
  const [liveStatus, setLiveStatus] = useState<'live' | 'connecting' | 'disconnected'>('connecting');
  const [clearOpen, setClearOpen] = useState(false);

  const queryKey = ['clipboard-items', user?.uid];

  const itemsQuery = useQuery({
    queryKey,
    enabled: Boolean(user),
    queryFn: pullClipboardItems,
    refetchOnWindowFocus: true,
    staleTime: 15_000,
  });

  useEffect(() => {
    if (!user) return;
    return subscribeClipboardChanges(
      user.uid,
      () => {
        void queryClient.invalidateQueries({ queryKey: ['clipboard-items', user.uid] });
      },
      setLiveStatus,
    );
  }, [user, queryClient]);

  const sendMutation = useMutation({
    mutationFn: (content: string) => pushClipboardEntry(content),
    onSuccess: (result) => {
      if (result.status === 'rejected') {
        const msg =
          result.reason === 'sensitive_blocked'
            ? 'Blocked by sensitive-content protection (looks like a password, OTP, token, or card).'
            : `Entry rejected (${result.reason ?? 'invalid'}).`;
        setFeedback({ kind: 'warn', text: msg });
        return;
      }
      setDraft('');
      setFeedback({
        kind: 'ok',
        text:
          result.status === 'deduplicated'
            ? 'Already in your history — existing 15-day expiry preserved.'
            : 'Saved and synced to your devices.',
      });
      void queryClient.invalidateQueries({ queryKey });
    },
    onError: (err) => {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Unable to sync entry.',
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: deleteClipboardItem,
    onMutate: async (itemId) => {
      await queryClient.cancelQueries({ queryKey });
      const prev = queryClient.getQueryData<{
        items: ClipboardItem[];
        complete: boolean;
        syncPaused: boolean;
      }>(queryKey);
      if (prev) {
        queryClient.setQueryData(queryKey, {
          ...prev,
          items: prev.items.filter((i) => i.id !== itemId),
        });
      }
      return { prev };
    },
    onError: (_err, _id, ctx) => {
      if (ctx?.prev) queryClient.setQueryData(queryKey, ctx.prev);
      setFeedback({ kind: 'err', text: 'Failed to delete entry.' });
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey });
    },
  });

  const clearMutation = useMutation({
    mutationFn: clearClipboardHistory,
    onSuccess: () => {
      setClearOpen(false);
      setFeedback({ kind: 'ok', text: 'Clipboard history cleared.' });
      void queryClient.invalidateQueries({ queryKey });
    },
    onError: () => {
      setClearOpen(false);
      setFeedback({ kind: 'err', text: 'Failed to clear history.' });
    },
  });

  const draftSensitive = useMemo(() => looksSensitive(draft), [draft]);

  const handlePasteFromClipboard = async () => {
    setFeedback(null);
    if (!navigator.clipboard?.readText) {
      setFeedback({
        kind: 'warn',
        text: 'Browser clipboard read is unavailable here. Paste manually into the box below.',
      });
      return;
    }
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) {
        setFeedback({ kind: 'warn', text: 'Your clipboard is empty.' });
        return;
      }
      setDraft(text.slice(0, 10000));
    } catch {
      setFeedback({
        kind: 'warn',
        text: 'Clipboard permission denied. Paste manually with Ctrl+V / Cmd+V.',
      });
    }
  };

  const handleSend = () => {
    const trimmed = draft.trim();
    if (!trimmed) return;
    if (draftSensitive) {
      setFeedback({
        kind: 'warn',
        text: 'Likely sensitive content (OTP, password, token, or payment details) stays off the cloud.',
      });
      return;
    }
    setFeedback(null);
    sendMutation.mutate(trimmed);
  };

  const handleCopy = async (item: ClipboardItem) => {
    try {
      await navigator.clipboard.writeText(item.content);
      setCopiedId(item.id);
      window.setTimeout(() => {
        setCopiedId((current) => (current === item.id ? null : current));
      }, 1800);
    } catch {
      setFeedback({ kind: 'warn', text: 'Browser denied clipboard write permission.' });
    }
  };

  const visibleItems = useMemo(() => {
    const now = Date.now();
    const q = search.trim().toLowerCase();
    return (itemsQuery.data?.items ?? []).filter((item) => {
      if (isExpired(item.expires_at, now)) return false;
      if (filter !== 'all' && item.content_type !== filter) return false;
      if (q && !item.content.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [itemsQuery.data?.items, search, filter]);

  const syncPaused = itemsQuery.data?.syncPaused ?? false;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Clipboard</h1>
          <p className="mt-0.5 text-sm text-[var(--ink-muted)]">
            Synced entries expire automatically 15 days after capture.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span
            className="inline-flex items-center gap-1.5 rounded-full border bg-[var(--surface)] px-2.5 py-1 text-xs font-medium text-[var(--ink-muted)]"
            role="status"
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                syncPaused
                  ? 'bg-[var(--warn)]'
                  : liveStatus === 'live'
                    ? 'bg-[var(--live)]'
                    : 'bg-[var(--ink-subtle)]'
              }`}
            />
            {syncPaused ? 'Paused' : liveStatus === 'live' ? 'Live' : liveStatus === 'connecting' ? 'Connecting' : 'Offline'}
          </span>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => void itemsQuery.refetch()}
            disabled={itemsQuery.isFetching}
            aria-label="Refresh clipboard history"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${itemsQuery.isFetching ? 'animate-spin' : ''}`} />
            <span>Sync</span>
          </Button>
          {(itemsQuery.data?.items.length ?? 0) > 0 ? (
            <Button size="sm" variant="ghost" onClick={() => setClearOpen(true)}>
              Clear all
            </Button>
          ) : null}
        </div>
      </div>

      {syncPaused ? (
        <div className="flex items-center gap-2.5 rounded-[8px] border border-[var(--warn)]/30 bg-[var(--warn-bg)] px-3.5 py-2.5 text-sm text-[var(--warn)]">
          <PauseCircle className="h-4 w-4 shrink-0" />
          <span>Sync is paused in your account settings. Existing items remain visible until they expire.</span>
        </div>
      ) : null}

      {/* Composer */}
      <section aria-label="Add clipboard entry" className="rounded-[10px] border bg-[var(--surface)] p-4">
        <label htmlFor="clip-composer" className="sr-only">
          New clipboard text
        </label>
        <textarea
          id="clip-composer"
          rows={3}
          maxLength={10000}
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            if (feedback) setFeedback(null);
          }}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
              e.preventDefault();
              handleSend();
            }
          }}
          placeholder="Paste text, a URL, or a note to send to your Android device..."
          className="w-full resize-none rounded-[6px] border bg-[var(--bg)] px-3 py-2.5 text-sm placeholder:text-[var(--ink-subtle)]"
        />

        {draftSensitive ? (
          <div className="mt-2.5 flex items-center gap-2 rounded-[6px] border border-[var(--warn)]/30 bg-[var(--warn-bg)] px-3 py-2 text-xs text-[var(--warn)]">
            <ShieldAlert className="h-4 w-4 shrink-0" />
            <span>
              This looks sensitive (OTP, password, API key, or card number) and will not be uploaded to the cloud.
            </span>
          </div>
        ) : null}

        {feedback ? (
          <p
            role="status"
            className={`mt-2.5 text-xs ${
              feedback.kind === 'err'
                ? 'text-[var(--danger)]'
                : feedback.kind === 'warn'
                  ? 'text-[var(--warn)]'
                  : 'text-[var(--live)]'
            }`}
          >
            {feedback.text}
          </p>
        ) : null}

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Button size="sm" variant="secondary" onClick={() => void handlePasteFromClipboard()}>
              <ClipboardPaste className="h-3.5 w-3.5" />
              <span>Paste from clipboard</span>
            </Button>
            <span className="tabular-nums text-[11px] text-[var(--ink-subtle)]">
              {draft.length.toLocaleString()} / 10,000
            </span>
          </div>
          <Button
            size="sm"
            variant="primary"
            disabled={!draft.trim() || draftSensitive || sendMutation.isPending}
            onClick={handleSend}
          >
            <Send className="h-3.5 w-3.5" />
            <span>{sendMutation.isPending ? 'Sending...' : 'Send to devices'}</span>
          </Button>
        </div>
        <p className="mt-2 text-[11px] text-[var(--ink-subtle)]">
          Browser clipboard access only happens when you click Paste or use Cmd/Ctrl+V.
        </p>
      </section>

      {/* Search + filter tabs */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 sm:max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ink-subtle)]" />
          <input
            type="search"
            aria-label="Search clipboard history"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search history..."
            className="h-9 w-full rounded-[6px] border bg-[var(--surface)] pl-8 pr-3 text-sm placeholder:text-[var(--ink-subtle)]"
          />
        </div>

        <div
          role="tablist"
          aria-label="Filter by content type"
          className="inline-flex items-center gap-0.5 rounded-[8px] border bg-[var(--surface)] p-0.5"
        >
          {FILTERS.map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => setFilter(tab.id)}
                className={`relative h-7 rounded-[6px] px-3 text-xs font-medium cursor-pointer transition-colors duration-150 ${
                  active ? 'text-[var(--ink)]' : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
                }`}
              >
                {active ? (
                  <motion.span
                    layoutId="clipboard-filter-pill"
                    transition={{ type: 'spring', duration: 0.4, bounce: 0 }}
                    className="absolute inset-0 rounded-[6px] bg-[var(--elevated)]"
                  />
                ) : null}
                <span className="relative z-10">{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* History list */}
      {itemsQuery.isLoading ? (
        <div className="space-y-2" role="status" aria-busy="true" aria-label="Loading clipboard entries">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-20 rounded-[8px] border bg-[var(--surface)] animate-pulse" />
          ))}
        </div>
      ) : itemsQuery.isError ? (
        <div className="rounded-[10px] border border-[var(--danger)]/30 bg-[var(--danger-bg)] p-6 text-center">
          <p className="text-sm font-medium text-[var(--danger)]">
            {itemsQuery.error instanceof Error ? itemsQuery.error.message : 'Unable to load clipboard history.'}
          </p>
          <Button size="sm" className="mt-3" onClick={() => void itemsQuery.refetch()}>
            Retry
          </Button>
        </div>
      ) : visibleItems.length === 0 ? (
        <div role="status" className="rounded-[10px] border border-dashed bg-[var(--surface)] px-6 py-12 text-center">
          <p className="text-sm font-medium">
            {search || filter !== 'all' ? 'No matching entries' : 'Your clipboard is empty'}
          </p>
          <p className="mt-1 text-xs text-[var(--ink-muted)]">
            {search || filter !== 'all'
              ? 'Try clearing your search or switching filters.'
              : 'Send an item above or copy text on your Android device to see it here.'}
          </p>
        </div>
      ) : (
        <ul role="list" className="space-y-2">
          <AnimatePresence initial={false} mode="popLayout">
            {visibleItems.map((item) => {
              const isCopied = copiedId === item.id;
              return (
                <motion.li
                  key={item.id}
                  layout={reduce ? false : 'position'}
                  initial={reduce ? { opacity: 0 } : { opacity: 0, y: 8 }}
                  animate={reduce ? { opacity: 1 } : { opacity: 1, y: 0 }}
                  exit={reduce ? { opacity: 0 } : { opacity: 0, y: -8 }}
                  transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
                  className="rounded-[8px] border bg-[var(--surface)] p-4 transition-colors duration-150"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="break-words whitespace-pre-wrap text-sm leading-relaxed">
                        {item.content}
                      </p>
                      <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[var(--ink-subtle)]">
                        <span className="inline-flex items-center gap-1 capitalize">
                          {item.origin === 'android' ? (
                            <Smartphone className="h-3 w-3" />
                          ) : (
                            <Laptop className="h-3 w-3" />
                          )}
                          {item.origin}
                        </span>
                        <span className="uppercase tracking-wide">{item.content_type}</span>
                        <span className="tabular-nums">{formatRelativeTime(item.captured_at)}</span>
                        <span className="tabular-nums">{formatRemaining(item.expires_at)}</span>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      {item.content_type === 'url' ? (
                        <a
                          href={item.content}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label="Open link in new tab"
                          className="press-scale inline-flex h-8 w-8 items-center justify-center rounded-[6px] text-[var(--ink-muted)] hover:text-[var(--ink)] hover-surface"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      ) : null}
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => void handleCopy(item)}
                        aria-label={isCopied ? 'Copied' : 'Copy entry'}
                      >
                        <CopyIconSwap copied={isCopied} />
                        <span className="hidden sm:inline">{isCopied ? 'Copied' : 'Copy'}</span>
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => deleteMutation.mutate(item.id)}
                        aria-label="Delete entry"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                </motion.li>
              );
            })}
          </AnimatePresence>
        </ul>
      )}

      <ConfirmDialog
        open={clearOpen}
        onClose={() => setClearOpen(false)}
        title="Clear all clipboard history?"
        description="This permanently removes every synced clipboard entry across all of your devices."
      >
        <div className="flex justify-end gap-2">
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
        </div>
      </ConfirmDialog>
    </div>
  );
}
