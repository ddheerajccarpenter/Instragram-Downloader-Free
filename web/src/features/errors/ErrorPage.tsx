import { Link } from 'react-router-dom';
import { Home, RefreshCw, Search } from 'lucide-react';
import { Surface } from '../../components/Surface';
import { Button } from '../../components/Button';
import { Seo } from '../../components/Seo';
import type { SeoRouteKey } from '../../lib/seo';

export type ErrorCode = 400 | 403 | 404 | 429 | 500 | 503 | 505;

type ErrorMeta = {
  seoKey: SeoRouteKey;
  heading: string;
  description: string;
  primaryAction: 'home' | 'reload';
};

const ERROR_COPY: Record<ErrorCode, ErrorMeta> = {
  400: {
    seoKey: 'error_400',
    heading: 'Bad request',
    description: 'The link or parameters could not be understood. Return home and try again.',
    primaryAction: 'home',
  },
  403: {
    seoKey: 'error_403',
    heading: 'Access denied',
    description: 'You do not have permission to view this page or resource.',
    primaryAction: 'home',
  },
  404: {
    seoKey: 'error_404',
    heading: 'Page not found',
    description: 'The page you requested does not exist or has been moved.',
    primaryAction: 'home',
  },
  429: {
    seoKey: 'error_429',
    heading: 'Too many requests',
    description: 'You hit a temporary rate limit. Wait a minute and try again.',
    primaryAction: 'reload',
  },
  500: {
    seoKey: 'error_500',
    heading: 'Something went wrong',
    description: 'An unexpected error occurred while loading this page. Reloading usually resolves it.',
    primaryAction: 'reload',
  },
  503: {
    seoKey: 'error_503',
    heading: 'Service unavailable',
    description: 'InstaVault is temporarily unavailable or under maintenance. Check back shortly.',
    primaryAction: 'reload',
  },
  505: {
    seoKey: 'error_505',
    heading: 'HTTP version not supported',
    description: 'Your browser or network proxy sent an unsupported HTTP protocol version. Try updating or reloading.',
    primaryAction: 'reload',
  },
};

export function ErrorPage({ code }: { code: ErrorCode }) {
  const meta = ERROR_COPY[code];

  return (
    <>
      <Seo route={meta.seoKey} />
      <div className="flex min-h-[100dvh] flex-col items-center justify-center px-4 py-12 text-center">
        <Surface className="w-full max-w-md p-6 sm:p-8">
          <p className="font-mono text-xs tabular-nums text-[var(--ink-subtle)]">Error {code}</p>
          <h1 className="mt-2 text-balance text-xl font-semibold text-[var(--ink)]">
            {meta.heading}
          </h1>
          <p className="mt-2 text-pretty text-sm text-[var(--ink-muted)]">{meta.description}</p>

          <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
            {meta.primaryAction === 'reload' ? (
              <Button variant="primary" size="sm" onClick={() => window.location.reload()}>
                <RefreshCw className="size-3.5" />
                <span>Reload page</span>
              </Button>
            ) : (
              <Button asChild variant="primary" size="sm">
                <Link to="/">
                  <Home className="size-3.5" />
                  <span>Go home</span>
                </Link>
              </Button>
            )}

            {meta.primaryAction === 'reload' ? (
              <Button asChild variant="secondary" size="sm">
                <Link to="/">
                  <Home className="size-3.5" />
                  <span>Go home</span>
                </Link>
              </Button>
            ) : (
              <Button asChild variant="secondary" size="sm">
                <Link to="/downloader">
                  <Search className="size-3.5" />
                  <span>Open Fetch</span>
                </Link>
              </Button>
            )}
          </div>
        </Surface>
      </div>
    </>
  );
}
