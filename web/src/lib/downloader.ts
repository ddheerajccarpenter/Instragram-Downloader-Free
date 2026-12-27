// Individual & multi-file downloader (separate files, NEVER ZIP by default).
// Falls back to InstaVault's SSRF-safe CDN proxy when browser CORS blocks Meta CDN fetches.

import { getFirebaseIdToken } from './firebase';
import { edgeFunctionUrl } from './supabase';

export type DownloadStatus = 'pending' | 'downloading' | 'done' | 'failed';

export type DownloadableFile = {
  id: string;
  url: string;
  filename: string;
};

export type DownloadResult = {
  id: string;
  filename: string;
  status: 'done' | 'failed';
  error?: string;
};

function triggerAnchorDownload(href: string, filename: string): void {
  const link = document.createElement('a');
  link.href = href;
  link.download = filename;
  link.rel = 'noopener noreferrer';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  window.setTimeout(() => link.remove(), 1500);
}

function isMetaCdnUrl(rawUrl: string): boolean {
  try {
    const host = new URL(rawUrl).hostname.toLowerCase();
    return (
      host === 'cdninstagram.com' ||
      host.endsWith('.cdninstagram.com') ||
      host === 'fbcdn.net' ||
      host.endsWith('.fbcdn.net')
    );
  } catch {
    return false;
  }
}

async function downloadViaProxy(file: DownloadableFile): Promise<DownloadResult> {
  const token = await getFirebaseIdToken(false);
  if (!token) {
    return {
      id: file.id,
      filename: file.filename,
      status: 'failed',
      error: 'Browser blocked direct download. Sign in to retry via secure download proxy.',
    };
  }
  const res = await fetch(edgeFunctionUrl('fetch-media', 'download'), {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ url: file.url, filename: file.filename }),
  });
  if (!res.ok) {
    return {
      id: file.id,
      filename: file.filename,
      status: 'failed',
      error: res.status === 429 ? 'Rate limited — wait a moment and retry.' : `HTTP ${res.status}`,
    };
  }
  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);
  triggerAnchorDownload(objectUrl, file.filename);
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 10_000);
  return { id: file.id, filename: file.filename, status: 'done' };
}

/**
 * Download a single media item to the user's device as an independent file.
 * Supports blob:/data: URLs directly, tries CORS fetch first, and falls back
 * to the allowlisted Meta CDN proxy when needed to preserve custom filenames.
 */
export async function downloadSingleFile(file: DownloadableFile): Promise<DownloadResult> {
  try {
    if (file.url.startsWith('blob:') || file.url.startsWith('data:')) {
      triggerAnchorDownload(file.url, file.filename);
      return { id: file.id, filename: file.filename, status: 'done' };
    }

    const res = await fetch(file.url, { mode: 'cors' });
    if (!res.ok) {
      if (isMetaCdnUrl(file.url)) return await downloadViaProxy(file);
      return {
        id: file.id,
        filename: file.filename,
        status: 'failed',
        error: `HTTP ${res.status}`,
      };
    }
    const blob = await res.blob();
    const objectUrl = URL.createObjectURL(blob);
    triggerAnchorDownload(objectUrl, file.filename);
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 10_000);
    return { id: file.id, filename: file.filename, status: 'done' };
  } catch (err) {
    if (isMetaCdnUrl(file.url)) {
      try {
        return await downloadViaProxy(file);
      } catch {
        // Fall through to honest error below.
      }
    }
    return {
      id: file.id,
      filename: file.filename,
      status: 'failed',
      error:
        err instanceof Error
          ? err.message
          : 'Browser blocked or failed to download this file. Try downloading it individually.',
    };
  }
}

/**
 * Sequentially download multiple selected files one by one as separate independent
 * downloads (no ZIP archive), supporting optional cancellation and live progress.
 */
export async function downloadAllSequentially(
  files: DownloadableFile[],
  onProgress: (id: string, status: DownloadStatus, error?: string, index?: number) => void,
  delayMs = 450,
  signal?: AbortSignal,
): Promise<DownloadResult[]> {
  const results: DownloadResult[] = [];
  for (let i = 0; i < files.length; i++) {
    if (signal?.aborted) break;
    const file = files[i];
    onProgress(file.id, 'downloading', undefined, i + 1);
    const result = await downloadSingleFile(file);
    onProgress(file.id, result.status, result.error, i + 1);
    results.push(result);
    if (i < files.length - 1 && delayMs > 0 && !signal?.aborted) {
      await new Promise((resolve) => window.setTimeout(resolve, delayMs));
    }
  }
  return results;
}
