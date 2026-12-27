import { useEffect, useState, type ChangeEvent, type DragEvent } from 'react';
import { motion } from 'motion/react';
import { AlertTriangle, Download, ImagePlus, Loader2, Sparkles } from 'lucide-react';
import { downloadAllSequentially, downloadSingleFile } from '../../lib/downloader';
import { getFirebaseIdToken } from '../../lib/firebase';
import { edgeFunctionUrl } from '../../lib/supabase';
import { Surface } from '../../components/Surface';
import { Switch } from '../../components/liquid-glass/controls/Switch';
import { RangeSlider } from '../../components/liquid-glass/controls/RangeSlider';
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
  file: File;
  filename: string;
  resolution: '2K' | '4K';
  saveToCloud: boolean;
}): Promise<EnhanceImageResult> {
  const token = await getFirebaseIdToken(false);
  if (!token) throw new Error('Please sign in first.');

  const form = new FormData();
  form.append('file', params.file);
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
    const code = typeof data?.error === 'string' ? data.error : `http_${res.status}`;
    if (res.status === 403 || code === 'forbidden') throw new Error('Access denied.');
    if (code === 'openai_not_configured') {
      throw new Error('OpenAI enhancer key is not configured on the backend.');
    }
    throw new Error(`Enhancement failed (${code}).`);
  }
  return data as EnhanceImageResult;
}

/**
 * Protected admin-only OpenAI Image Enhancer module.
 * Imported lazily ONLY inside `AdminPanel.tsx` after backend role verification.
 * Server enforces `private.instavault_admins` (or future Cashfree entitlements).
 */
export default function AdminEnhancerPanel() {
  const [file, setFile] = useState<File | null>(null);
  const [filename, setFilename] = useState('image.png');
  const [originalUrl, setOriginalUrl] = useState<string | null>(null);
  const [resolution, setResolution] = useState<'2K' | '4K'>('2K');
  const [saveToCloud, setSaveToCloud] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<EnhanceImageResult | null>(null);
  const [comparePos, setComparePos] = useState(50);

  useEffect(() => {
    return () => {
      if (originalUrl?.startsWith('blob:')) URL.revokeObjectURL(originalUrl);
    };
  }, [originalUrl]);

  const loadFile = (picked?: File) => {
    setError(null);
    setResult(null);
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
    setOriginalUrl(URL.createObjectURL(picked));
  };

  const handleFilePick = (event: ChangeEvent<HTMLInputElement>) => {
    loadFile(event.target.files?.[0]);
    event.target.value = '';
  };

  const handleDrop = (event: DragEvent<HTMLLabelElement>) => {
    event.preventDefault();
    setDragOver(false);
    loadFile(event.dataTransfer.files?.[0]);
  };

  const handleEnhance = async () => {
    if (!file) return;
    setError(null);
    setBusy(true);
    try {
      const enhanced = await enhanceImageWithOpenAI({ file, filename, resolution, saveToCloud });
      setResult(enhanced);
      setComparePos(50);
      toast(`Enhanced (${enhanced.model})`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Enhancement failed.');
    } finally {
      setBusy(false);
    }
  };

  const downloadOriginal = async () => {
    if (!originalUrl) return;
    await downloadSingleFile({ id: 'orig', url: originalUrl, filename });
  };

  const downloadEnhanced = async () => {
    if (!result) return;
    await downloadSingleFile({
      id: 'enh',
      url: result.enhanced_signed_url || result.enhanced_data_url,
      filename: result.enhanced_filename,
    });
  };

  const downloadBoth = async () => {
    if (!originalUrl || !result) return;
    await downloadAllSequentially(
      [
        { id: 'orig', url: originalUrl, filename },
        {
          id: 'enh',
          url: result.enhanced_signed_url || result.enhanced_data_url,
          filename: result.enhanced_filename,
        },
      ],
      () => {},
      400,
    );
    toast('Downloaded both versions');
  };

  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-base font-semibold tracking-tight">AI Image Enhancer</h2>
        <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
          Server-side OpenAI image enhancement restricted to verified admin access (future Cashfree entitlement ready).
        </p>
      </div>

      <Surface variant="subtle" className="flex items-start gap-2.5 p-3.5 text-xs text-[var(--warn)]">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
        <p>
          AI enhancement can slightly alter small text, numbers, labels, or chart details. Always inspect the comparison slider against the original image.
        </p>
      </Surface>

      <Surface className="space-y-4 p-4 sm:p-5">
        <label
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={handleDrop}
          className={`flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed px-4 py-6 text-center transition-[transform,border-color,background-color] duration-150 ${
            dragOver
              ? 'scale-[0.99] border-[var(--focus)] bg-[var(--focus)]/5'
              : 'border-[var(--border-strong)] bg-[var(--elevated)]/50 hover:bg-[var(--elevated)]'
          }`}
        >
          <ImagePlus className="h-5 w-5 text-[var(--ink-subtle)]" strokeWidth={1.6} />
          <span className="max-w-full truncate text-sm font-medium text-[var(--ink)]">
            {file ? file.name : 'Drop an image or click to select'}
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
          <div className="flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--elevated)] p-1">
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
            label="Save copies privately"
            size="sm"
          />

          <Button variant="primary" disabled={!file || busy} onClick={() => void handleEnhance()}>
            {busy ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Sparkles className="h-4 w-4" />
            )}
            <span>{busy ? 'Enhancing...' : 'Enhance'}</span>
          </Button>
        </div>

        {busy ? (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="space-y-2 border-t pt-4"
          >
            <div className="skeleton h-48 w-full rounded-xl" />
            <p className="text-center text-xs text-[var(--ink-subtle)]">
              Processing with OpenAI on the backend…
            </p>
          </motion.div>
        ) : null}

        {error ? (
          <div
            role="alert"
            className="rounded-xl border border-[var(--danger)]/30 bg-[var(--danger-bg)] px-3 py-2 text-xs text-[var(--danger)]"
          >
            {error}
          </div>
        ) : null}
      </Surface>

      {result && originalUrl ? (
        <Surface className="space-y-4 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-medium">Before and after</h3>
              <p className="tabular-nums text-xs text-[var(--ink-muted)]">
                {result.model} · {result.enhanced_width ?? '?'}×{result.enhanced_height ?? '?'} ·{' '}
                {(result.enhanced_bytes / 1024).toFixed(0)} KB
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" variant="secondary" onClick={() => void downloadOriginal()}>
                <Download className="h-3.5 w-3.5" />
                Original
              </Button>
              <Button size="sm" variant="primary" onClick={() => void downloadEnhanced()}>
                <Download className="h-3.5 w-3.5" />
                Enhanced
              </Button>
              <Button size="sm" variant="secondary" onClick={() => void downloadBoth()}>
                Download Both
              </Button>
            </div>
          </div>

          <div className="img-outline relative aspect-video w-full overflow-hidden rounded-xl bg-[var(--elevated)]">
            <img src={originalUrl} alt="Original" className="h-full w-full object-contain" />
            <img
              src={result.enhanced_signed_url || result.enhanced_data_url}
              alt="Enhanced"
              className="pointer-events-none absolute inset-0 h-full w-full object-contain"
              style={{ clipPath: `inset(0 ${100 - comparePos}% 0 0)` }}
            />
            <div
              className="pointer-events-none absolute inset-y-0 w-px bg-white/90"
              style={{ left: `${comparePos}%` }}
            />
          </div>

          <RangeSlider
            label="Enhanced / Original"
            value={comparePos}
            onChange={setComparePos}
            min={0}
            max={100}
            step={1}
            size="sm"
            showValue
          />
        </Surface>
      ) : originalUrl && !busy ? (
        <Surface className="space-y-3 p-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="truncate text-sm font-medium">{filename}</h3>
            <Button size="sm" variant="secondary" onClick={() => void downloadOriginal()}>
              <Download className="h-3.5 w-3.5" />
              Download original
            </Button>
          </div>
          <img
            src={originalUrl}
            alt="Original preview"
            className="img-outline mx-auto max-h-80 rounded-xl object-contain"
          />
        </Surface>
      ) : null}
    </section>
  );
}
