// Individual & multi-file downloader (separate files, NEVER ZIP by default).
// Handles browser multi-download throttling honestly and reports per-file status.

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

/**
 * Download a single media item to the user's device as an independent file.
 * Supports blob:/data: URLs directly and fetches remote HTTPS URLs into a Blob
 * so the browser honours the custom `download` filename attribute.
 */
export async function downloadSingleFile(file: DownloadableFile): Promise<DownloadResult> {
  try {
    if (file.url.startsWith('blob:') || file.url.startsWith('data:')) {
      triggerAnchorDownload(file.url, file.filename);
      return { id: file.id, filename: file.filename, status: 'done' };
    }

    const res = await fetch(file.url, { mode: 'cors' });
    if (!res.ok) {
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
 * Sequentially download multiple selected files as separate independent downloads
 * (no ZIP archive), spacing requests to reduce browser multi-download blocking.
 */
export async function downloadAllSequentially(
  files: DownloadableFile[],
  onProgress: (id: string, status: DownloadStatus, error?: string) => void,
  delayMs = 400,
): Promise<DownloadResult[]> {
  const results: DownloadResult[] = [];
  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    onProgress(file.id, 'downloading');
    const result = await downloadSingleFile(file);
    onProgress(file.id, result.status, result.error);
    results.push(result);
    if (i < files.length - 1 && delayMs > 0) {
      await new Promise((resolve) => window.setTimeout(resolve, delayMs));
    }
  }
  return results;
}
