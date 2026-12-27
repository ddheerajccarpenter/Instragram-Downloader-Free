import { useEffect, useRef } from 'react';

type AdSlotProps = {
  slotId: string;
  format?: 'auto' | 'horizontal' | 'rectangle';
  className?: string;
};

declare global {
  interface Window {
    adsbygoogle?: unknown[];
  }
}

let adScriptLoaded = false;

function getAdSenseClient(): string {
  const id = (import.meta.env.VITE_ADSENSE_CLIENT_ID as string | undefined)?.trim() ?? '';
  return /^ca-pub-\d{10,20}$/.test(id) ? id : '';
}

function ensureAdSenseScript(clientId: string) {
  if (adScriptLoaded || typeof document === 'undefined') return;
  adScriptLoaded = true;
  const script = document.createElement('script');
  script.async = true;
  script.crossOrigin = 'anonymous';
  script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(clientId)}`;
  document.head.appendChild(script);
}

/**
 * Future-ready, CLS-safe Google AdSense slot.
 * Renders nothing when `VITE_ADSENSE_CLIENT_ID` is unset so zero empty boxes
 * or third-party scripts impact performance before AdSense approval.
 */
export function AdSlot({ slotId, format = 'auto', className = '' }: AdSlotProps) {
  const clientId = getAdSenseClient();
  const pushedRef = useRef(false);

  useEffect(() => {
    if (!clientId || !slotId || pushedRef.current) return;
    ensureAdSenseScript(clientId);
    pushedRef.current = true;
    try {
      (window.adsbygoogle = window.adsbygoogle || []).push({});
    } catch {
      // Ignore AdSense initialization errors when blocked by ad blockers.
    }
  }, [clientId, slotId]);

  if (!clientId || !slotId) return null;

  return (
    <aside
      aria-label="Advertisement"
      className={`min-h-[90px] w-full overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] ${className}`}
    >
      <ins
        className="adsbygoogle block"
        data-ad-client={clientId}
        data-ad-slot={slotId}
        data-ad-format={format}
        data-full-width-responsive="true"
      />
    </aside>
  );
}
