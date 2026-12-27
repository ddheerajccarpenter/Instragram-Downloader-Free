import { useEffect, useMemo, useState, type ChangeEvent, type DragEvent, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { motion } from 'motion/react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  ImagePlus,
  Link2,
  Loader2,
  Tag,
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
import { Seo } from '../../components/Seo';
import { Surface } from '../../components/Surface';
import { Input } from '../../components/Input';
import { Checkbox } from '../../components/liquid-glass/controls/Checkbox';
import { toast } from '../../components/liquid-glass/glass-toast';
import { Button } from '../../components/Button';
import { PageTransition } from '../../components/PageTransition';

const plural = new Intl.PluralRules('en-US');
const EASE_OUT = [0.23, 1, 0.32, 1] as const;

export function DownloaderPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();

  const [urlInput, setUrlInput] = useState(searchParams.get('url') ?? '');
  const [titleInput, setTitleInput] = useState('');
  const [caption, setCaption] = useState('');
  const [sourceType, setSourceType] = useState<'instagram_url' | 'upload'>('instagram_url');
  const [sourceUrl, setSourceUrl] = useState<string | null>(null);
  const [items, setItems] = useState<MediaItem[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [downloadStates, setDownloadStates] = useState<
    Record<string, { status: DownloadStatus; error?: string }>
  >({});
  const [fetching, setFetching] = useState(false);
  const [downloadingAll, setDownloadingAll] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'info' | 'warn' | 'err' | 'ok'; text: string } | null>(
    null,
  );

  useEffect(() => {
    const paramUrl = searchParams.get('url');
    if (paramUrl) setUrlInput(paramUrl);
  }, [searchParams]);

  useEffect(() => {
    return () => {
      items.forEach((item) => {
        if (item.url.startsWith('blob:')) URL.revokeObjectURL(item.url);
      });
    };
  }, [items]);

  const applyNewFilenames = (
    rawTitle: string,
    list: MediaItem[],
    fallback = 'InstaVault_Post',
  ): MediaItem[] => {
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
    if (items.length > 0) setItems((prev) => applyNewFilenames(nextTitle, prev));
  };

  const ingestFiles = (rawFiles: File[]) => {
    const fileList = rawFiles.filter((f) => ['image/png', 'image/jpeg', 'image/webp'].includes(f.type));
    if (fileList.length === 0) {
      setNotice({ kind: 'warn', text: 'Select one or more PNG, JPEG, or WebP images.' });
      return;
    }

    const baseTitle =
      titleInput.trim() || fileList[0].name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');
    const created: MediaItem[] = fileList.map((file, idx) => ({
      id: crypto.randomUUID(),
      index: idx + 1,
      media_type: 'image',
      url: URL.createObjectURL(file),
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
    setNotice(null);
    toast(
      `Loaded ${named.length} ${plural.select(named.length) === 'one' ? 'image' : 'images'}`,
    );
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
          text: 'Sign in with Google to query URLs via the official Instagram Graph API, or drop owned images below without signing in.',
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
      toast(
        `Retrieved ${named.length} ${plural.select(named.length) === 'one' ? 'item' : 'items'}`,
      );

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
    } catch (err) {
      setNotice({ kind: 'err', text: err instanceof Error ? err.message : 'Unable to fetch media.' });
    } finally {
      setFetching(false);
    }
  };

  const handleUploadOwnedImages = (event: ChangeEvent<HTMLInputElement>) => {
    ingestFiles(Array.from(event.target.files ?? []));
    event.target.value = '';
  };

  const handleDrop = (event: DragEvent<HTMLLabelElement>) => {
    event.preventDefault();
    setDragOver(false);
    ingestFiles(Array.from(event.dataTransfer.files ?? []));
  };

  const toggleSelect = (id: string, checked: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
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
    if (res.status === 'done') toast(`Saved ${item.filename}`);
    else setNotice({ kind: 'err', text: `Failed to download ${item.filename}: ${res.error}` });
  };

  const handleDownloadAll = async () => {
    const selected = items.filter((i) => selectedIds.has(i.id));
    if (selected.length === 0) return;

    setDownloadingAll(true);
    setNotice({
      kind: 'info',
      text: `Downloading ${selected.length} separate ${plural.select(selected.length) === 'one' ? 'file' : 'files'} (no ZIP). Allow multiple downloads if prompted.`,
    });

    const results = await downloadAllSequentially(
      selected.map((i) => ({ id: i.id, url: i.url, filename: i.filename })),
      (id, status, error) => setDownloadStates((prev) => ({ ...prev, [id]: { status, error } })),
      400,
    );

    const okCount = results.filter((r) => r.status === 'done').length;
    const failCount = results.length - okCount;
    if (failCount === 0) toast(`Downloaded ${okCount} separate files`);
    else
      setNotice({
        kind: 'warn',
        text: `${okCount} downloaded, ${failCount} blocked or failed. Retry individually below.`,
      });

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
    <PageTransition>
      <Seo route="downloader" />
      <div className="space-y-6">
        <div>
          <h1 className="text-balance text-xl font-semibold">Downloader</h1>
          <p className="mt-1 text-pretty text-sm text-[var(--ink-muted)]">
            Fetch authorized Instagram media or drop owned carousel images to rename and download separately.
          </p>
        </div>

        <Surface className="space-y-4 p-4 sm:p-5">
          <form onSubmit={(e) => void handleFetch(e)} className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
            <div className="min-w-0 flex-1">
              <Input
                type="url"
                inputSize="lg"
                clearable
                onClear={() => setUrlInput('')}
                start={<Link2 className="size-4" />}
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                enterKeyHint="go"
                placeholder="Paste Instagram post, carousel, or Reel link"
                aria-label="Instagram URL"
              />
            </div>
            <Button type="submit" variant="primary" disabled={fetching} className="h-11 shrink-0 px-6">
              {fetching ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}
              <span>{fetching ? 'Fetching...' : 'Get Download'}</span>
            </Button>
          </form>

          <details className="group border-t border-[var(--border)] pt-3">
            <summary className="cursor-pointer select-none text-xs font-medium text-[var(--ink-muted)] transition-colors duration-150 hover:text-[var(--ink)]">
              Or upload owned images directly
            </summary>
            <label
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={handleDrop}
              className={`mt-3 flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed px-4 py-5 text-center transition-[transform,border-color,background-color] duration-150 ${
                dragOver
                  ? 'scale-[0.99] border-[var(--focus)] bg-[var(--focus)]/5'
                  : 'border-[var(--border-strong)] bg-[var(--elevated)]/50 hover:bg-[var(--elevated)]'
              }`}
            >
              <ImagePlus className="size-5 text-[var(--ink-subtle)]" strokeWidth={1.6} />
              <span className="text-sm font-medium text-[var(--ink)]">
                Drop owned images here or click to browse
              </span>
              <span className="text-xs text-[var(--ink-subtle)]">
                PNG, JPEG, or WebP · separate numbered downloads
              </span>
              <input
                type="file"
                multiple
                accept="image/png,image/jpeg,image/webp"
                onChange={handleUploadOwnedImages}
                className="sr-only"
              />
            </label>
          </details>
        </Surface>

        {notice ? (
          <Surface
            variant="subtle"
            role={notice.kind === 'err' ? 'alert' : 'status'}
            className="flex items-start gap-2.5 px-4 py-3 text-xs text-[var(--ink-muted)]"
          >
            <AlertCircle
              className={`mt-0.5 h-4 w-4 shrink-0 ${
                notice.kind === 'err'
                  ? 'text-[var(--danger)]'
                  : notice.kind === 'warn'
                    ? 'text-[var(--warn)]'
                    : 'text-[var(--ink-subtle)]'
              }`}
            />
            <span className="min-w-0 break-words">{notice.text}</span>
          </Surface>
        ) : null}

        {items.length > 0 ? (
          <div className="space-y-4">
            <Surface className="flex flex-col gap-3 p-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="min-w-0 flex-1">
                <Input
                  clearable
                  onClear={() => handleRenameTitle('')}
                  start={<Tag className="h-4 w-4" />}
                  value={titleInput}
                  onChange={(e) => handleRenameTitle(e.target.value)}
                  placeholder="Title for smart filenames"
                  aria-label="Smart filename title"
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
                    {downloadingAll ? 'Downloading...' : `Download All (${selectedIds.size})`}
                  </span>
                </Button>
              </div>
            </Surface>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {items.map((item, idx) => {
                const selected = selectedIds.has(item.id);
                const dl = downloadStates[item.id];
                return (
                  <motion.div
                    key={item.id}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.2, delay: Math.min(idx * 0.04, 0.24), ease: EASE_OUT }}
                  >
                    <Surface
                      className={`flex h-full flex-col overflow-hidden ${
                        selected ? 'border-[var(--ink)]/50' : ''
                      }`}
                    >
                      <div className="img-outline relative aspect-[4/5] bg-[var(--elevated)]">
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
                        <div className="absolute left-2.5 top-2.5 flex items-center gap-2 rounded-full bg-black/60 px-2.5 py-1 text-[11px] font-medium tabular-nums text-white backdrop-blur-sm">
                          <Checkbox
                            checked={selected}
                            onChange={(checked) => toggleSelect(item.id, checked)}
                            shape="circle"
                            size="sm"
                          />
                          <span>
                            {String(item.index).padStart(2, '0')} / {String(items.length).padStart(2, '0')}
                          </span>
                        </div>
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
                          <p
                            className="truncate font-mono text-[11px] font-medium text-[var(--ink)]"
                            title={item.filename}
                          >
                            {item.filename}
                          </p>
                          <p className="mt-0.5 tabular-nums text-[11px] text-[var(--ink-subtle)]">
                            {item.extension.toUpperCase()}
                            {item.byte_size ? ` · ${(item.byte_size / 1024).toFixed(0)} KB` : ''}
                          </p>
                        </div>

                        <Button
                          size="sm"
                          variant="primary"
                          className="w-full"
                          disabled={dl?.status === 'downloading'}
                          onClick={() => void handleDownloadOne(item)}
                        >
                          <Download className="h-3.5 w-3.5" />
                          <span>{dl?.status === 'downloading' ? 'Saving...' : 'Download'}</span>
                        </Button>
                      </div>
                    </Surface>
                  </motion.div>
                );
              })}
            </div>
          </div>
        ) : null}
      </div>
    </PageTransition>
  );
}
