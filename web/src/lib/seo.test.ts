import { describe, expect, it } from 'vitest';
import { PAGE_SEO, PUBLIC_INDEXABLE_PATHS, resolveCanonicalUrl, sanitizePathForAnalytics } from './seo';

describe('SEO registry', () => {
  it('marks public landing and info pages as index, follow', () => {
    for (const key of ['home', 'downloader', 'about', 'privacy', 'terms', 'contact'] as const) {
      expect(PAGE_SEO[key].robots).toBe('index, follow');
      expect(PAGE_SEO[key].title.length).toBeGreaterThan(10);
      expect(PAGE_SEO[key].description.length).toBeGreaterThan(30);
      expect(PUBLIC_INDEXABLE_PATHS).toContain(PAGE_SEO[key].path);
    }
  });

  it('marks private, admin, and all error pages as noindex, nofollow', () => {
    const noindexKeys = [
      'history',
      'saved',
      'settings',
      'login',
      'admin',
      'error_400',
      'error_403',
      'error_404',
      'error_429',
      'error_500',
      'error_503',
      'error_505',
    ] as const;

    for (const key of noindexKeys) {
      expect(PAGE_SEO[key].robots).toBe('noindex, nofollow');
      expect(PAGE_SEO[key].title.length).toBeGreaterThan(8);
      expect(PAGE_SEO[key].description.length).toBeGreaterThan(15);
    }
  });

  it('never exposes admin path in canonical URLs or analytics', () => {
    expect(sanitizePathForAnalytics('/dheerajcarpentercreatedadmin')).toBeNull();
    expect(sanitizePathForAnalytics('/downloader?url=https://instagram.com/p/abc')).toBe('/downloader');
    expect(resolveCanonicalUrl('/downloader')).toMatch(/\/downloader$/);
    expect(PAGE_SEO.admin.path).toBe('/404');
  });
});
