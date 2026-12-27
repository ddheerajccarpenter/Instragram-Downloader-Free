export type SeoRouteKey =
  | 'home'
  | 'downloader'
  | 'history'
  | 'saved'
  | 'settings'
  | 'login'
  | 'about'
  | 'privacy'
  | 'terms'
  | 'contact'
  | 'admin'
  | 'error_400'
  | 'error_403'
  | 'error_404'
  | 'error_429'
  | 'error_500'
  | 'error_503'
  | 'error_505';

export type SeoConfig = {
  title: string;
  description: string;
  path: string;
  robots: 'index, follow' | 'noindex, nofollow';
  ogType?: 'website' | 'article';
  keywords?: string;
  jsonLd?: Record<string, unknown>;
};

const DEFAULT_SITE_URL = 'https://instragramdownloaderfree.pages.dev';

export function getSiteUrl(): string {
  const configured = (import.meta.env.VITE_SITE_URL as string | undefined)?.trim();
  if (!configured) return DEFAULT_SITE_URL;
  return configured.replace(/\/+$/, '');
}

export function resolveCanonicalUrl(path: string): string {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return `${getSiteUrl()}${normalized === '/' ? '/' : normalized}`;
}

export const PUBLIC_INDEXABLE_PATHS = [
  '/',
  '/downloader',
  '/about',
  '/privacy',
  '/terms',
  '/contact',
] as const;

export const PAGE_SEO: Record<SeoRouteKey, SeoConfig> = {
  home: {
    title: 'InstaVault — Save Instagram Carousel Images Separately',
    description:
      'Download Instagram carousel images as separate files with clean numbered filenames. Local-first, fast, and free with optional Google sign-in for cloud history sync.',
    path: '/',
    robots: 'index, follow',
    ogType: 'website',
    keywords:
      'Instagram carousel downloader, download Instagram images separately, smart filename downloader, InstaVault',
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'WebApplication',
      name: 'InstaVault',
      applicationCategory: 'MultimediaApplication',
      operatingSystem: 'Web, Android, iOS, macOS, Windows',
      description:
        'Save Instagram carousel images as separate files with clean numbered filenames and optional cloud history sync.',
      offers: {
        '@type': 'Offer',
        price: '0',
        priceCurrency: 'USD',
      },
    },
  },
  downloader: {
    title: 'Fetch Media — InstaVault Downloader',
    description:
      'Fetch authorized Instagram posts or drop owned carousel images to generate smart numbered filenames and download each image as a separate file.',
    path: '/downloader',
    robots: 'index, follow',
    ogType: 'website',
    keywords:
      'Instagram fetch media, multi image downloader, carousel saver without ZIP, numbered image filenames',
  },
  about: {
    title: 'About InstaVault — Local-First Carousel Saving',
    description:
      'Learn how InstaVault works, why it uses official Instagram APIs only, and how it keeps downloads private and local-first by default.',
    path: '/about',
    robots: 'index, follow',
    ogType: 'article',
  },
  privacy: {
    title: 'Privacy Policy — InstaVault',
    description:
      'How InstaVault handles optional Google sign-in, local browser history, private cloud backups, analytics, and deletion controls.',
    path: '/privacy',
    robots: 'index, follow',
    ogType: 'article',
  },
  terms: {
    title: 'Terms of Use — InstaVault',
    description:
      'Terms governing the use of InstaVault, copyright respect, official Instagram API boundaries, and acceptable downloads.',
    path: '/terms',
    robots: 'index, follow',
    ogType: 'article',
  },
  contact: {
    title: 'Contact — InstaVault',
    description:
      'Get in touch with InstaVault for support, privacy requests, or feedback.',
    path: '/contact',
    robots: 'index, follow',
    ogType: 'article',
  },
  history: {
    title: 'Download History — InstaVault',
    description:
      'View, search, reopen, and manage your local or synced InstaVault download history records.',
    path: '/history',
    robots: 'noindex, nofollow',
  },
  saved: {
    title: 'Saved Media — InstaVault',
    description:
      'Manage optional private cloud backups linked to your signed-in Google account on InstaVault.',
    path: '/saved',
    robots: 'noindex, nofollow',
  },
  settings: {
    title: 'Settings — InstaVault',
    description:
      'Manage account sync, optional cloud media storage, local browser history, and PWA installation.',
    path: '/settings',
    robots: 'noindex, nofollow',
  },
  login: {
    title: 'Sign In — InstaVault',
    description:
      'Optional Google sign-in to sync your InstaVault download history and private backups across devices.',
    path: '/login',
    robots: 'noindex, nofollow',
  },
  admin: {
    title: 'Page not found — InstaVault',
    description: 'The page you requested does not exist.',
    path: '/404',
    robots: 'noindex, nofollow',
  },
  error_400: {
    title: '400 Bad Request — InstaVault',
    description: 'The request could not be understood. Check the URL and try again.',
    path: '/400',
    robots: 'noindex, nofollow',
  },
  error_403: {
    title: '403 Access Denied — InstaVault',
    description: 'You do not have permission to access this resource.',
    path: '/403',
    robots: 'noindex, nofollow',
  },
  error_404: {
    title: '404 Page Not Found — InstaVault',
    description: 'The page you requested could not be found on InstaVault.',
    path: '/404',
    robots: 'noindex, nofollow',
  },
  error_429: {
    title: '429 Too Many Requests — InstaVault',
    description: 'Too many requests were sent in a short time. Wait a moment and try again.',
    path: '/429',
    robots: 'noindex, nofollow',
  },
  error_500: {
    title: '500 Internal Error — InstaVault',
    description: 'Something went wrong while loading this page. Reload to try again.',
    path: '/500',
    robots: 'noindex, nofollow',
  },
  error_503: {
    title: '503 Service Unavailable — InstaVault',
    description: 'InstaVault is temporarily unavailable or under maintenance. Try again shortly.',
    path: '/503',
    robots: 'noindex, nofollow',
  },
  error_505: {
    title: '505 HTTP Version Not Supported — InstaVault',
    description: 'Your browser or proxy sent an unsupported HTTP protocol version.',
    path: '/505',
    robots: 'noindex, nofollow',
  },
};

export function sanitizePathForAnalytics(pathname: string): string | null {
  const lower = pathname.toLowerCase();
  // Never track private admin routes or pass query strings containing pasted URLs.
  if (lower.includes('dheerajcarpentercreatedadmin')) return null;
  return pathname.split('?')[0].split('#')[0] || '/';
}
