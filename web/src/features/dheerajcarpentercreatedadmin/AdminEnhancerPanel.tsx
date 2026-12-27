import { useEffect, useState, type ChangeEvent, type DragEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, Check, Download, ImagePlus, Loader2, RotateCcw } from 'lucide-react';
import { downloadSingleFile } from '../../lib/downloader';
import { getFirebaseIdToken } from '../../lib/firebase';
import { edgeFunctionUrl } from '../../lib/supabase';
import { listSavedMedia, signSavedMediaUrl, type SavedMediaRecord } from '../../services/instavault';
import { Surface } from '../../components/Surface';
import { Switch } from '../../components/liquid-glass/controls/Switch';
import { Skeleton } from '../../components/Skeleton';
import { toast } from '../../components/liquid-glass/glass-toast';
import { Button } from '../../components/Button';

type EnhanceImageResult = {
  ok: true;
  model: string;
  resolution: '2K' | '4K';
  enhanced_filename: string;
  enhanced_mime: string;
  enhanced_width: number | null;
  enhanced_height: number | null;
  enhanced_bytes: number;
  enhanced_data_url: string;
  saved_to_cloud: boolean;
  original_signed_url: string | null;
  enhanced_signed_url: string | null;
  warning: string;
};

async function enhanceImageWithOpenAI(params: {
  file?: File | null;
  savedMediaId?: string | null;
  filename: string;
  resolution: '2K' | '4K';
  saveToCloud: boolean;
}): Promise<EnhanceImageResult> {
  const token = await getFirebaseIdToken(false);
  if (!token) throw new Error('Please sign in first.');

  const form = new FormData();
  if (params.savedMediaId) {
    form.append('saved_media_id', params.savedMediaId);
  } else if (params.file) {
    form.append('file', params.file);
  } else {
    throw new Error('Select an image first.');
  }
  form.append('filename', params.filename);
  form.append('resolution', params.resolution);
  form.append('save_to_cloud', String(params.saveToCloud));

  const res = await fetch(edgeFunctionUrl('enhance-image'), {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.ok) {
    if (res.status === 429) {
      const wait = typeof data?.retry_after_seconds === 'number' ? data.retry_after_seconds : 60;
      throw new Error(`Rate limit reached. Please wait ${wait}s before enhancing again.`);
    }
    const code = typeof data?.error === 'string' ? data.error : `http_${res.status}`;
    if (res.status === 403 || code === 'forbidden') throw new Error('Access denied.');
    if (code === 'openai_not_configured') {
      throw new Error('OpenAI enhancer key is not configured on the backend.');
    }
    throw new Error(`Enhancement failed (${code}).`);
  }
  return data as EnhanceImageResult;
}

function SavedThumb({
  item,
  selected,
  onSelect,
}: {
  item: SavedMediaRecord;
  selected: boolean;
  onSelect: (item: SavedMediaRecord, signedUrl: string) => void;
}) {
  const thumbQuery = useQuery({
    queryKey: ['iv-admin-thumb', item.id],
    staleTime: 240_000,
    queryFn: () => signSavedMediaUrl(item.id),
  });

  return (
    <button
      type="button"
      onClick={() => {
        if (thumbQuery.data) onSelect(item, thumbQuery.data);
      }}
      disabled={!thumbQuery.data}
      className={`group relative aspect-square overflow-hidden rounded-xl border bg-[var(--elevated)] text-left transition-colors duration-150 ${
        selected
          ? 'border-[var(--focus)] ring-2 ring-[var(--focus)]/30'
          : 'border-[var(--border)] hover:border-[var(--border-strong)]'
      }`}
      title={item.filename}
    >
      {thumbQuery.data ? (
        <img
          src={thumbQuery.data}
          alt={item.filename}
          className="img-outline size-full object-cover"
        />
      ) : (
        <Skeleton className="size-full rounded-none" />
      )}
      {selected ? (
        <span className="absolute right-1.5 top-1.5 flex size-5 items-center justify-center rounded-full bg-[var(--focus)] text-white">
          <Check className="size-3" />
        </span>
      ) : null}
    </button>
  );
}

/**
 * Protected admin-only OpenAI Image Enhancer module.
 * Imported lazily ONLY inside `AdminPanel.tsx` after backend role verification.
 */
export default function AdminEnhancerPanel() {
  const [file, setFile] = useState<File | null>(null);
  const [savedMediaId, setSavedMediaId] = useState<string | null>(null);
  const [filename, setFilename] = useState('image.png');
  const [selectedPreviewUrl, setSelectedPreviewUrl] = useState<string | null>(null);
  const [resolution, setResolution] = useState<'2K' | '4K'>('2K');
  const [saveToCloud, setSaveToCloud] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<EnhanceImageResult | null>(null);

  const savedQuery = useQuery({
    queryKey: ['iv-admin-saved-media'],
    queryFn: listSavedMedia,
    staleTime: 30_000,
  });

  useEffect(() => {
    return () => {
      if (selectedPreviewUrl?.startsWith('blob:')) URL.revokeObjectURL(selectedPreviewUrl);
    };
  }, [selectedPreviewUrl]);

  const loadLocalFile = (picked?: File) => {
    setError(null);
    setResult(null);
    setSavedMediaId(null);
    if (!picked) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(picked.type)) {
      setError('Only PNG, JPEG, and WebP images are supported.');
      return;
    }
    if (picked.size > 10 * 1024 * 1024) {
      setError('Maximum upload size is 10 MB.');
      return;
    }
    setFile(picked);
    setFilename(picked.name);
    setSelectedPreviewUrl(URL.createObjectURL(picked));
  };

  const handleSelectFromSaved = (item: SavedMediaRecord, signedUrl: string) => {
    setError(null);
    setResult(null);
    setFile(null);
    setSavedMediaId(item.id);
    setFilename(item.filename);
    setSelectedPreviewUrl(signedUrl);
  };

  const handleFilePick = (event: ChangeEvent<HTMLInputElement>) => {
    loadLocalFile(event.target.files?.[0]);
    event.target.value = '';
  };

  const handleDrop = (event: DragEvent<HTMLLabelElement>) => {
    event.preventDefault();
    setDragOver(false);
    loadLocalFile(event.dataTransfer.files?.[0]);
  };

  const handleEnhance = async () => {
    if ((!file && !savedMediaId) || busy) return;
    setError(null);
    setBusy(true);
    try {
      const enhanced = await enhanceImageWithOpenAI({
        file,
        savedMediaId,
        filename,
        resolution,
        saveToCloud,
      });
      setResult(enhanced);
      toast(`Enhanced (${enhanced.model})`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Enhancement failed.');
    } finally {
      setBusy(false);
    }
  };

  const downloadEnhanced = async () => {
    if (!result) return;
    await downloadSingleFile({
      id: 'enh',
      url: result.enhanced_signed_url || result.enhanced_data_url,
      filename: result.enhanced_filename,
    });
    toast(`Downloaded ${result.enhanced_filename}`);
  };

  const savedImages = (savedQuery.data ?? []).filter((item) => item.kind === 'original');

  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-base font-semibold">AI Image Enhancer</h2>
        <p className="mt-0.5 text-pretty text-xs text-[var(--ink-muted)]">
          Pick an image from your history/saved media or upload one, then click the circular AI button in the bottom-right corner to enhance and download.
        </p>
      </div>

      <Surface variant="subtle" className="flex items-start gap-2.5 p-3.5 text-xs text-[var(--warn)]">
        <AlertTriangle className="mt-0.5 size-4 shrink-0" />
        <p className="text-pretty">
          AI enhancement can slightly alter small text, numbers, labels, or chart details. Rate limited to 6 enhancements per minute per account.
        </p>
      </Surface>

      {/* Select image from admin's Saved / History */}
      <Surface className="space-y-3 p-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-medium text-[var(--ink)]">Select from saved history</h3>
          <span className="tabular-nums text-xs text-[var(--ink-subtle)]">
            {savedImages.length} {savedImages.length === 1 ? 'image' : 'images'}
          </span>
        </div>

        {savedQuery.isLoading ? (
          <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-5">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="aspect-square w-full rounded-xl" />
            ))}
          </div>
        ) : savedImages.length === 0 ? (
          <p className="text-xs text-[var(--ink-subtle)]">
            No saved images in your history yet. Upload an image below or enable Cloud Media Storage in Settings.
          </p>
        ) : (
          <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-5">
            {savedImages.slice(0, 15).map((item) => (
              <SavedThumb
                key={item.id}
                item={item}
                selected={savedMediaId === item.id}
                onSelect={handleSelectFromSaved}
              />
            ))}
          </div>
        )}
      </Surface>

      {/* Upload + controls */}
      <Surface className="space-y-4 p-4">
        <label
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={handleDrop}
          className={`flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed px-4 py-5 text-center transition-[transform,border-color,background-color] duration-150 ${
            dragOver
              ? 'scale-[0.99] border-[var(--focus)] bg-[var(--focus)]/5'
              : 'border-[var(--border-strong)] bg-[var(--elevated)]/50 hover:bg-[var(--elevated)]'
          }`}
        >
          <ImagePlus className="size-5 text-[var(--ink-subtle)]" strokeWidth={1.6} />
          <span className="max-w-full truncate text-sm font-medium text-[var(--ink)]">
            Or drop an image here
          </span>
          <span className="text-xs text-[var(--ink-subtle)]">PNG, JPEG, or WebP · max 10 MB</span>
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={handleFilePick}
            className="sr-only"
          />
        </label>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--elevated)] p-1">
            {(['2K', '4K'] as const).map((tier) => (
              <button
                key={tier}
                type="button"
                onClick={() => setResolution(tier)}
                className={`rounded-full px-3 py-1 text-xs font-medium transition-colors duration-150 ${
                  resolution === tier
                    ? 'bg-[var(--surface)] text-[var(--ink)] shadow-xs'
                    : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
                }`}
              >
                {tier === '2K' ? '2K Standard' : '4K High'}
              </button>
            ))}
          </div>

          <Switch
            checked={saveToCloud}
            onChange={setSaveToCloud}
            label="Save enhanced copy"
            size="sm"
          />
        </div>

        {error ? (
          <div
            role="alert"
            className="rounded-xl border border-[var(--danger)]/30 bg-[var(--danger-bg)] px-3 py-2 text-xs text-[var(--danger)]"
          >
            {error}
          </div>
        ) : null}
      </Surface>

      {/* Selected image preview with circular bottom-right AI button -> Enhanced output */}
      {result ? (
        <Surface className="space-y-4 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <h3 className="text-sm font-medium text-[var(--ink)]">Enhanced image</h3>
              <p className="truncate font-mono text-xs tabular-nums text-[var(--ink-muted)]">
                {result.enhanced_filename} · {result.enhanced_width ?? '?'}×
                {result.enhanced_height ?? '?'} · {(result.enhanced_bytes / 1024).toFixed(0)} KB
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setResult(null)}
              >
                <RotateCcw className="size-3.5" />
                <span>Original</span>
              </Button>
              <Button size="sm" variant="primary" onClick={() => void downloadEnhanced()}>
                <Download className="size-3.5" />
                <span>Download</span>
              </Button>
            </div>
          </div>

          <div className="img-outline overflow-hidden rounded-xl bg-[var(--elevated)]">
            <img
              src={result.enhanced_signed_url || result.enhanced_data_url}
              alt="Enhanced result"
              className="mx-auto max-h-[520px] w-full object-contain"
            />
          </div>
        </Surface>
      ) : selectedPreviewUrl ? (
        <Surface className="space-y-3 p-4">
          <div className="flex items-center justify-between gap-2">
            <p className="truncate font-mono text-xs font-medium text-[var(--ink)]" title={filename}>
              {filename}
            </p>
            <span className="shrink-0 text-xs text-[var(--ink-subtle)]">
              Tap AI to enhance
            </span>
          </div>

          <div className="img-outline relative overflow-hidden rounded-xl bg-[var(--elevated)]">
            <img
              src={selectedPreviewUrl}
              alt={filename}
              className={`mx-auto max-h-[480px] w-full object-contain transition-opacity duration-200 ${
                busy ? 'opacity-45' : 'opacity-100'
              }`}
            />

            {busy ? (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/25 text-white backdrop-blur-[2px]">
                <Loader2 className="size-7 animate-spin" />
                <span className="text-xs font-medium">Enhancing image…</span>
              </div>
            ) : null}

            {/* Circular rounded AI action button at the bottom-right corner */}
            <button
              type="button"
              onClick={() => void handleEnhance()}
              disabled={busy}
              aria-label="Enhance image with AI"
              className="absolute bottom-3 right-3 flex size-12 cursor-pointer items-center justify-center rounded-full border border-white/25 bg-[#09090b]/90 text-xs font-semibold tracking-tight text-white shadow-lg backdrop-blur-md transition-[transform,opacity,background-color] duration-150 hover:scale-105 hover:bg-[#09090b] active:scale-95 disabled:cursor-wait disabled:opacity-70"
            >
              {busy ? <Loader2 className="size-5 animate-spin" /> : 'AI'}
            </button>
          </div>
        </Surface>
      ) : null}
    </section>
  );
}
