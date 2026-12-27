import { sanitizePathForAnalytics } from './seo';

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

let initialized = false;

export function isAnalyticsEnabled(): boolean {
  const id = (import.meta.env.VITE_GA4_MEASUREMENT_ID as string | undefined)?.trim();
  return Boolean(id && /^G-[A-Z0-9]+$/i.test(id));
}

/**
 * Loads Google Analytics 4 lazily after initial render ONLY when
 * `VITE_GA4_MEASUREMENT_ID` is configured. Zero script overhead otherwise.
 */
export function initAnalytics(): void {
  if (initialized || typeof window === 'undefined') return;
  const id = (import.meta.env.VITE_GA4_MEASUREMENT_ID as string | undefined)?.trim();
  if (!id || !/^G-[A-Z0-9]+$/i.test(id)) return;
  initialized = true;

  const load = () => {
    window.dataLayer = window.dataLayer || [];
    window.gtag = function gtag(...args: unknown[]) {
      window.dataLayer!.push(args);
    };
    window.gtag('js', new Date());
    window.gtag('config', id, {
      send_page_view: false,
      anonymize_ip: true,
    });

    const script = document.createElement('script');
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(id)}`;
    document.head.appendChild(script);
  };

  if ('requestIdleCallback' in window) {
    (window as Window & { requestIdleCallback: (cb: () => void) => void }).requestIdleCallback(load);
  } else {
    setTimeout(load, 1200);
  }
}

/**
 * Tracks a sanitized pageview (never includes query strings or private admin routes).
 */
export function trackPageView(pathname: string): void {
  if (!initialized || typeof window.gtag !== 'function') return;
  const cleanPath = sanitizePathForAnalytics(pathname);
  if (!cleanPath) return;
  window.gtag('event', 'page_view', {
    page_path: cleanPath,
    page_title: document.title,
  });
}

/**
 * Anonymous aggregate interaction event (never pass Instagram URLs, emails, or media names).
 */
export function trackEvent(name: 'fetch_attempt' | 'download_batch' | 'upload_local', count?: number): void {
  if (!initialized || typeof window.gtag !== 'function') return;
  window.gtag('event', name, count !== undefined ? { item_count: count } : undefined);
}
