import { useEffect, useState, type ChangeEvent } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { AlertTriangle, Download, ImagePlus, Loader2, LogIn, Sparkles } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { downloadAllSequentially, downloadSingleFile } from '../../lib/downloader';
import { enhanceImageWithGemini, type EnhanceImageResult } from '../../services/instavault';
import { Button } from '../../components/Button';

type EnhanceNavState = {
  file?: File;
  filename?: string;
  previewUrl?: string;
} | null;

export function EnhancePage() {
  const { user, profile } = useAuth();
  const location = useLocation();
  const navState = (location.state as EnhanceNavState) ?? null;

  const [file, setFile] = useState<File | null>(navState?.file ?? null);
  const [filename, setFilename] = useState<string>(navState?.filename ?? 'study_note.jpg');
  const [originalUrl, setOriginalUrl] = useState<string | null>(navState?.previewUrl ?? null);
  const [resolution, setResolution] = useState<'2K' | '4K'>('2K');
  const [saveToCloud, setSaveToCloud] = useState<boolean>(profile?.cloud_save_media ?? false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<EnhanceImageResult | null>(null);
  const [comparePos, setComparePos] = useState(50);

  useEffect(() => {
    return () => {
      if (originalUrl?.startsWith('blob:') && originalUrl !== navState?.previewUrl) {
        URL.revokeObjectURL(originalUrl);
      }
    };
  }, [originalUrl, navState?.previewUrl]);

  const handleFilePick = (event: ChangeEvent<HTMLInputElement>) => {
    setError(null);
    setResult(null);
    const picked = event.target.files?.[0];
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

  const handleEnhance = async () => {
    if (!file) return;
    setError(null);
    setBusy(true);
    try {
      const enhanced = await enhanceImageWithGemini({
        file,
        filename,
        resolution,
        saveToCloud,
      });
      setResult(enhanced);
      setComparePos(50);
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
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">AI Image Enhancer</h1>
        <p className="mt-0.5 text-sm text-[var(--ink-muted)]">
          Manually upscale low-resolution images with Google Gemini. Your original file is never overwritten.
        </p>
      </div>

      {/* Explicit educational content disclaimer */}
      <div className="flex items-start gap-2.5 rounded-[10px] border border-[var(--warn)]/30 bg-[var(--warn-bg)] p-3.5 text-xs text-[var(--warn)]">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
        <p>
          <strong>Educational chart & text warning:</strong> AI upscaling can reconstruct or slightly alter small text, numbers, symbols, labels, or diagram details. Always inspect the before/after comparison before relying on enhanced study notes or charts.
        </p>
      </div>

      {/* Controls */}
      <section className="rounded-[10px] border bg-[var(--surface)] p-5">
        <div className="grid gap-4 sm:grid-cols-[1fr_auto_auto] sm:items-end">
          <div>
            <label htmlFor="iv-enhance-file" className="mb-1 block text-xs font-medium text-[var(--ink-muted)]">
              Image file (PNG, JPEG, WebP · max 10 MB)
            </label>
            <input
              id="iv-enhance-file"
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={handleFilePick}
              className="block w-full rounded-[6px] border bg-[var(--bg)] px-3 py-1.5 text-xs"
            />
          </div>

          <div>
            <label htmlFor="iv-enhance-res" className="mb-1 block text-xs font-medium text-[var(--ink-muted)]">
              Target resolution
            </label>
            <select
              id="iv-enhance-res"
              value={resolution}
              onChange={(e) => setResolution(e.target.value as '2K' | '4K')}
              className="h-9 rounded-[6px] border bg-[var(--bg)] px-3 text-sm"
            >
              <option value="2K">2K Crisp</option>
              <option value="4K">4K Ultra</option>
            </select>
          </div>

          <Button variant="primary" disabled={!file || busy || !user} onClick={() => void handleEnhance()}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            <span>{busy ? 'Enhancing...' : 'Enhance Image'}</span>
          </Button>
        </div>

        {!user ? (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-[8px] border bg-[var(--bg)] px-3 py-2 text-xs text-[var(--ink-muted)]">
            <span>Sign in with Google to run Gemini AI enhancement (server-side protected).</span>
            <Link to="/login">
              <Button size="sm" variant="secondary">
                <LogIn className="h-3 w-3" />
                Sign in
              </Button>
            </Link>
          </div>
        ) : null}

        <label className="mt-3 inline-flex cursor-pointer items-center gap-2 text-xs text-[var(--ink-muted)]">
          <input
            type="checkbox"
            checked={saveToCloud}
            onChange={(e) => setSaveToCloud(e.target.checked)}
            className="h-3.5 w-3.5"
          />
          Also save original & enhanced copies privately to Cloud Storage
        </label>

        {error ? (
          <div role="alert" className="mt-3 rounded-[8px] border border-[var(--danger)]/30 bg-[var(--danger-bg)] px-3 py-2 text-xs text-[var(--danger)]">
            {error}
          </div>
        ) : null}
      </section>

      {/* Preview / Comparison */}
      {!originalUrl ? (
        <div className="rounded-[10px] border border-dashed bg-[var(--surface)] px-6 py-14 text-center">
          <ImagePlus className="mx-auto h-8 w-8 text-[var(--ink-subtle)]" />
          <p className="mt-2 text-sm font-medium">Select an image to enhance</p>
          <p className="mt-1 text-xs text-[var(--ink-muted)]">
            Processed securely on the server with Gemini API — API keys never leave the backend.
          </p>
        </div>
      ) : result ? (
        <section className="space-y-4 rounded-[10px] border bg-[var(--surface)] p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold">Before & After Comparison</h2>
              <p className="text-xs text-[var(--ink-muted)]">
                Model: {result.model} · Output: {result.enhanced_width ?? '?'}×{result.enhanced_height ?? '?'} (
                {(result.enhanced_bytes / 1024).toFixed(0)} KB)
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

          <div className="relative aspect-video w-full overflow-hidden rounded-[8px] border bg-[var(--bg)]">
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
          <div className="flex items-center gap-3 text-xs text-[var(--ink-muted)]">
            <span>Enhanced</span>
            <input
              type="range"
              min={0}
              max={100}
              value={comparePos}
              onChange={(e) => setComparePos(Number(e.target.value))}
              aria-label="Before and after comparison slider"
              className="flex-1"
            />
            <span>Original</span>
          </div>
        </section>
      ) : (
        <section className="rounded-[10px] border bg-[var(--surface)] p-5">
          <div className="flex items-center justify-between gap-2 pb-3">
            <h2 className="text-sm font-semibold">Original Preview ({filename})</h2>
            <Button size="sm" variant="secondary" onClick={() => void downloadOriginal()}>
              <Download className="h-3.5 w-3.5" />
              Download Original
            </Button>
          </div>
          <img
            src={originalUrl}
            alt="Original preview"
            className="mx-auto max-h-96 rounded-[8px] border bg-[var(--bg)] object-contain"
          />
        </section>
      )}
    </div>
  );
}
