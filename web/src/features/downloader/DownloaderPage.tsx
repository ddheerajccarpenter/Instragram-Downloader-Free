import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { motion, useReducedMotion } from 'motion/react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  ImagePlus,
  Loader2,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { parseInstagramUrl } from '../../lib/instagram';
import { generateUniqueFilenames } from '../../lib/filenames';
import {
  downloadAllSequentially,
  downloadSingleFile,
  type DownloadStatus,
} from '../../lib/downloader';
import {
  createHistoryEntry,
  fetchInstagramMedia,
  type MediaItem,
} from '../../services/instavault';
import { addLocalHistory } from '../../lib/localHistory';
import { Button } from '../../components/Button';

export function DownloaderPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const reduce = useReducedMotion();
  const [searchParams] = useSearchParams();

  const [urlInput, setUrlInput] = useState(searchParams.get('url') ?? '');
  const [titleInput, setTitleInput] = useState('');
  const [caption, setCaption] = useState('');
  const [sourceType, setSourceType] = useState<'instagram_url' | 'upload'>('instagram_url');
  const [sourceUrl, setSourceUrl] = useState<string | null>(null);
  const [items, setItems] = useState<MediaItem[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [downloadStates, setDownloadStates] = useState<Record<string, { status: DownloadStatus; error?: string }>>({});
  const [fetching, setFetching] = useState(false);
  const [downloadingAll, setDownloadingAll] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'info' | 'warn' | 'err' | 'ok'; text: string } | null>(null);

  useEffect(() => {
    const paramUrl = searchParams.get('url');
    if (paramUrl) setUrlInput(paramUrl);
  }, [searchParams]);

  // Revoke object URLs created for local uploads on unmount.
  useEffect(() => {
    return () => {
      items.forEach((item) => {
        if (item.url.startsWith('blob:')) URL.revokeObjectURL(item.url);
      });
    };
  }, [items]);

  const applyNewFilenames = (rawTitle: string, list: MediaItem[], fallback = 'InstaVault_Post'): MediaItem[] => {
    const names = generateUniqueFilenames(
      rawTitle,
      list.map((i) => i.extension),
      [],
      fallback,
    );
    return list.map((item, idx) => ({ ...item, filename: names[idx] }));
  };

  const handleRenameTitle = (nextTitle: string) => {
    setTitleInput(nextTitle);
    if (items.length > 0) {
      setItems((prev) => applyNewFilenames(nextTitle, prev));
    }
  };

  const handleFetch = async (event: FormEvent) => {
    event.preventDefault();
    setNotice(null);
    const parsed = parseInstagramUrl(urlInput);
    if (!parsed.valid || !parsed.normalizedUrl || !parsed.shortcode) {
      setNotice({ kind: 'err', text: 'Enter a valid Instagram post, Reel, or TV URL.' });
      return;
    }

    setFetching(true);
    try {
      if (!user) {
        setSourceUrl(parsed.normalizedUrl);
        setNotice({
          kind: 'info',
          text: 'Sign in with Google (top right) to check URLs through the authorized Instagram Graph API, or upload owned images below right now without signing in.',
        });
        return;
      }
      const res = await fetchInstagramMedia(parsed.normalizedUrl);
      if (!res.ok) {
        setSourceUrl(parsed.normalizedUrl);
        setNotice({ kind: 'warn', text: res.message });
        return;
      }

      const rawItems: MediaItem[] = res.items.map((item) => ({
        id: crypto.randomUUID(),
        index: item.index,
        media_type: item.media_type,
        url: item.url,
        thumbnail_url: item.thumbnail_url,
        extension: item.extension,
        filename: '',
      }));
      const named = applyNewFilenames(res.title, rawItems, `Instagram_${res.shortcode}`);
      setItems(named);
      setSelectedIds(new Set(named.map((i) => i.id)));
      setTitleInput(res.title);
      setCaption(res.caption);
      setSourceType('instagram_url');
      setSourceUrl(parsed.normalizedUrl);
      setDownloadStates({});
      setNotice({ kind: 'ok', text: `Retrieved ${named.length} media item${named.length === 1 ? '' : 's'}.` });

      if (user) {
        await createHistoryEntry({
          user_id: user.uid,
          source_url: parsed.normalizedUrl,
          source_type: 'instagram_url',
          title: res.title,
          caption: res.caption,
          media_count: named.length,
          downloaded_count: 0,
          status: 'fetched',
          items: named.map((i) => ({ index: i.index, filename: i.filename, media_type: i.media_type })),
        }).catch(() => {});
        void queryClient.invalidateQueries({ queryKey: ['iv-history', user.uid] });
      }
    } catch (err) {
      setNotice({ kind: 'err', text: err instanceof Error ? err.message : 'Unable to fetch media.' });
    } finally {
      setFetching(false);
    }
  };

  const handleUploadOwnedImages = (event: ChangeEvent<HTMLInputElement>) => {
    const fileList = Array.from(event.target.files ?? []).filter((f) =>
      ['image/png', 'image/jpeg', 'image/webp'].includes(f.type),
    );
    if (fileList.length === 0) {
      setNotice({ kind: 'warn', text: 'Select one or more PNG, JPEG, or WebP images.' });
      return;
    }

    const baseTitle = titleInput.trim() || fileList[0].name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');
    const created: MediaItem[] = fileList.map((file, idx) => ({
      id: crypto.randomUUID(),
      index: idx + 1,
      media_type: 'image',
      url: URL.createObjectURL(file),
      thumbnail_url: undefined,
      extension: file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg',
      filename: '',
      byte_size: file.size,
      localFile: file,
    }));
    const named = applyNewFilenames(baseTitle, created);
    setTitleInput(baseTitle);
    setCaption('');
    setSourceType('upload');
    setSourceUrl(null);
    setItems(named);
    setSelectedIds(new Set(named.map((i) => i.id)));
    setDownloadStates({});
    setNotice({
      kind: 'ok',
      text: `Loaded ${named.length} image${named.length === 1 ? '' : 's'} with automatic filenames. Ready to download separately or enhance.`,
    });
    event.target.value = '';
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const allSelected = useMemo(
    () => items.length > 0 && items.every((i) => selectedIds.has(i.id)),
    [items, selectedIds],
  );

  const toggleSelectAll = () => {
    setSelectedIds(allSelected ? new Set() : new Set(items.map((i) => i.id)));
  };

  const handleDownloadOne = async (item: MediaItem) => {
    setDownloadStates((prev) => ({ ...prev, [item.id]: { status: 'downloading' } }));
    const res = await downloadSingleFile({ id: item.id, url: item.url, filename: item.filename });
    setDownloadStates((prev) => ({ ...prev, [item.id]: { status: res.status, error: res.error } }));
    if (res.status === 'failed') {
      setNotice({ kind: 'err', text: `Failed to download ${item.filename}: ${res.error}` });
    }
  };

  const handleDownloadAll = async () => {
    const selected = items.filter((i) => selectedIds.has(i.id));
    if (selected.length === 0) return;

    setDownloadingAll(true);
    setNotice({
      kind: 'info',
      text: `Downloading ${selected.length} separate file${selected.length === 1 ? '' : 's'} (no ZIP). Allow multiple downloads if your browser prompts.`,
    });

    const results = await downloadAllSequentially(
      selected.map((i) => ({ id: i.id, url: i.url, filename: i.filename })),
      (id, status, error) => {
        setDownloadStates((prev) => ({ ...prev, [id]: { status, error } }));
      },
      400,
    );

    const okCount = results.filter((r) => r.status === 'done').length;
    const failCount = results.length - okCount;

    if (failCount === 0) {
      setNotice({ kind: 'ok', text: `Downloaded all ${okCount} independent image files.` });
    } else {
      setNotice({
        kind: 'warn',
        text: `${okCount} downloaded, ${failCount} blocked or failed. Use the individual Download button on failed items below.`,
      });
    }

    const entryPayload = {
      source_url: sourceUrl,
      source_type: sourceType,
      title: titleInput.trim() || 'InstaVault Batch',
      caption,
      media_count: items.length,
      downloaded_count: okCount,
      status: (failCount === 0 ? 'downloaded' : okCount > 0 ? 'partial' : 'failed') as
        | 'downloaded'
        | 'partial'
        | 'failed',
      items: items.map((i) => ({
        index: i.index,
        filename: i.filename,
        media_type: i.media_type,
        downloaded: results.find((r) => r.id === i.id)?.status === 'done',
      })),
    };

    if (user && items.length > 0) {
      await createHistoryEntry({ user_id: user.uid, ...entryPayload }).catch(() => {});
      void queryClient.invalidateQueries({ queryKey: ['iv-history', user.uid] });
    } else if (items.length > 0) {
      addLocalHistory(entryPayload);
      void queryClient.invalidateQueries({ queryKey: ['iv-history', 'local'] });
    }

    setDownloadingAll(false);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Downloader</h1>
        <p className="mt-0.5 text-sm text-[var(--ink-muted)]">
          Fetch authorized Instagram media or load owned carousel images to rename and download separately.
        </p>
      </div>

      {/* URL fetch */}
      <form onSubmit={(e) => void handleFetch(e)} className="rounded-[10px] border bg-[var(--surface)] p-4">
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            type="url"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            placeholder="Paste Instagram post, carousel, or Reel URL..."
            aria-label="Instagram URL"
            className="h-10 flex-1 rounded-[6px] border bg-[var(--bg)] px-3 text-sm"
          />
          <Button type="submit" variant="primary" className="h-10 px-4" disabled={fetching}>
            {fetching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
            <span>{fetching ? 'Fetching...' : 'Fetch Media'}</span>
          </Button>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-3 border-t pt-3">
          <label className="press-scale inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-[6px] border bg-[var(--bg)] px-3 text-xs font-medium hover-surface">
            <ImagePlus className="h-3.5 w-3.5" />
            <span>Upload owned/authorized images</span>
            <input
              type="file"
              multiple
              accept="image/png,image/jpeg,image/webp"
              onChange={handleUploadOwnedImages}
              className="sr-only"
            />
          </label>
          <span className="text-[11px] text-[var(--ink-subtle)]">
            Authorized Instagram Graph API only — third-party scraping is never used.
          </span>
        </div>
      </form>

      {notice ? (
        <div
          role="status"
          className={`flex items-start gap-2 rounded-[8px] border px-3.5 py-2.5 text-xs ${
            notice.kind === 'err'
              ? 'border-[var(--danger)]/30 bg-[var(--danger-bg)] text-[var(--danger)]'
              : notice.kind === 'warn'
                ? 'border-[var(--warn)]/30 bg-[var(--warn-bg)] text-[var(--warn)]'
                : notice.kind === 'ok'
                  ? 'border-[var(--ok)]/30 bg-[var(--ok-bg)] text-[var(--ok)]'
                  : 'bg-[var(--surface)] text-[var(--ink-muted)]'
          }`}
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{notice.text}</span>
        </div>
      ) : null}

      {items.length > 0 ? (
        <div className="space-y-4">
          {/* Smart naming + batch controls */}
          <div className="flex flex-col gap-3 rounded-[10px] border bg-[var(--surface)] p-4 lg:flex-row lg:items-end lg:justify-between">
            <div className="flex-1">
              <label htmlFor="post-title" className="mb-1 block text-xs font-medium text-[var(--ink-muted)]">
                Smart filename title (updates every slide filename automatically)
              </label>
              <input
                id="post-title"
                type="text"
                value={titleInput}
                onChange={(e) => handleRenameTitle(e.target.value)}
                placeholder="Top 10 Habits To Do When You Wake Up"
                className="h-9 w-full rounded-[6px] border bg-[var(--bg)] px-3 text-sm"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" variant="secondary" onClick={toggleSelectAll}>
                {allSelected ? 'Deselect all' : `Select all (${items.length})`}
              </Button>
              <Button
                size="sm"
                variant="primary"
                disabled={selectedIds.size === 0 || downloadingAll}
                onClick={() => void handleDownloadAll()}
              >
                <Download className="h-3.5 w-3.5" />
                <span>
                  {downloadingAll
                    ? 'Downloading...'
                    : `Download All (${selectedIds.size})`}
                </span>
              </Button>
            </div>
          </div>

          {/* Responsive carousel gallery */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((item) => {
              const selected = selectedIds.has(item.id);
              const dl = downloadStates[item.id];
              return (
                <motion.article
                  key={item.id}
                  initial={reduce ? { opacity: 0 } : { opacity: 0, y: 8 }}
                  animate={reduce ? { opacity: 1 } : { opacity: 1, y: 0 }}
                  transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
                  className={`flex flex-col overflow-hidden rounded-[10px] border bg-[var(--surface)] ${
                    selected ? 'ring-1 ring-[var(--ink)]' : ''
                  }`}
                >
                  <div className="relative aspect-[4/5] bg-[var(--elevated)]">
                    {item.media_type === 'video' ? (
                      <video
                        src={item.url}
                        poster={item.thumbnail_url}
                        controls
                        className="h-full w-full object-contain"
                      />
                    ) : (
                      <img
                        src={item.thumbnail_url || item.url}
                        alt={`Slide ${item.index}`}
                        className="h-full w-full object-contain"
                      />
                    )}
                    <label className="absolute left-2.5 top-2.5 inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-black/70 px-2.5 py-1 text-[11px] font-medium text-white">
                      <input
                        type="checkbox"
                        checked={selected}
                        onChange={() => toggleSelect(item.id)}
                        className="h-3.5 w-3.5 accent-white"
                      />
                      Slide {item.index} / {items.length}
                    </label>
                    {dl?.status === 'done' ? (
                      <span className="absolute right-2.5 top-2.5 inline-flex items-center gap-1 rounded-full bg-[var(--ok)] px-2 py-0.5 text-[10px] font-medium text-white">
                        <CheckCircle2 className="h-3 w-3" />
                        Saved
                      </span>
                    ) : dl?.status === 'failed' ? (
                      <span className="absolute right-2.5 top-2.5 inline-flex items-center gap-1 rounded-full bg-[var(--danger)] px-2 py-0.5 text-[10px] font-medium text-white">
                        <XCircle className="h-3 w-3" />
                        Retry
                      </span>
                    ) : null}
                  </div>

                  <div className="flex flex-1 flex-col justify-between gap-3 p-3.5">
                    <div className="min-w-0">
                      <p className="truncate font-mono text-[11px] font-medium" title={item.filename}>
                        {item.filename}
                      </p>
                      <p className="mt-0.5 text-[11px] text-[var(--ink-subtle)] uppercase">
                        {item.media_type} · {item.extension}
                        {item.byte_size ? ` · ${(item.byte_size / 1024).toFixed(0)} KB` : ''}
                      </p>
                      {dl?.status === 'failed' && dl.error ? (
                        <p className="mt-1 text-[11px] text-[var(--danger)]">{dl.error}</p>
                      ) : null}
                    </div>

                    <div className="flex items-center gap-1.5">
                      <Button
                        size="sm"
                        variant="primary"
                        className="flex-1"
                        disabled={dl?.status === 'downloading'}
                        onClick={() => void handleDownloadOne(item)}
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>{dl?.status === 'downloading' ? 'Saving...' : 'Download'}</span>
                      </Button>
                      {item.media_type === 'image' ? (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() =>
                            navigate('/enhance', {
                              state: {
                                file: item.localFile,
                                filename: item.filename,
                                previewUrl: item.url,
                              },
                            })
                          }
                        >
                          <Sparkles className="h-3.5 w-3.5" />
                          <span>Enhance</span>
                        </Button>
                      ) : null}
                    </div>
                  </div>
                </motion.article>
              );
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
}
