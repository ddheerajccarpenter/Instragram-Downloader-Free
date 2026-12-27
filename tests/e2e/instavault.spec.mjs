import { test, expect } from '@playwright/test';

test('opens InstaVault Home directly without forced login and with SEO tags', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));

  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Save what inspires you.' })).toBeVisible();
  await expect(page.getByRole('link', { name: /sign in/i })).toBeVisible();
  await expect(page).toHaveTitle(/InstaVault/i);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'index, follow');
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', /\/$/);

  const body = (await page.textContent('body')) ?? '';
  expect(body.toLowerCase()).not.toContain('universal clipboard');
  expect(body.toLowerCase()).not.toContain('dheerajcarpenter450');
  expect(body.toLowerCase()).not.toContain('admin');
  expect(body.toLowerCase()).not.toContain('gemini');
  expect(errors).toEqual([]);
});

test('public info pages and downloader have unique indexable SEO', async ({ page }) => {
  const routes = ['/downloader', '/about', '/privacy', '/terms', '/contact'];
  const titles = new Set();
  for (const route of routes) {
    await page.goto(route);
    const title = await page.title();
    expect(title.length).toBeGreaterThan(10);
    expect(titles.has(title)).toBe(false);
    titles.add(title);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'index, follow');
    await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', /.{20,}/);
  }
});

test('private routes are accessible cleanly with noindex SEO', async ({ page }) => {
  for (const route of ['/history', '/saved', '/settings', '/login']) {
    await page.goto(route);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, nofollow');
    await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', /.{20,}/);
  }
});

test('all typed error pages and unknown routes render with noindex SEO', async ({ page }) => {
  const errorRoutes = [
    ['/400', 'Error 400'],
    ['/403', 'Error 403'],
    ['/404', 'Error 404'],
    ['/429', 'Error 429'],
    ['/500', 'Error 500'],
    ['/503', 'Error 503'],
    ['/505', 'Error 505'],
    ['/this-page-does-not-exist', 'Error 404'],
  ];

  for (const [route, label] of errorRoutes) {
    await page.goto(route);
    await expect(page.getByText(label)).toBeVisible();
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, nofollow');
  }
});

test('admin route returns generic 404 with noindex when signed out', async ({ page }) => {
  await page.goto('/dheerajcarpentercreatedadmin');
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, nofollow');
});

test('serves PWA, SEO, AdSense, and static error assets cleanly without leaks', async ({ request }) => {
  const manifestRes = await request.get('/manifest.webmanifest');
  expect(manifestRes.status()).toBe(200);
  const manifest = await manifestRes.json();
  expect(manifest.name).toBe('InstaVault');
  expect(manifest.description.toLowerCase()).not.toContain('gemini');

  const robotsRes = await request.get('/robots.txt');
  expect(robotsRes.status()).toBe(200);
  const robots = await robotsRes.text();
  expect(robots).toContain('Sitemap:');
  expect(robots).not.toContain('dheerajcarpentercreatedadmin');

  const sitemapRes = await request.get('/sitemap.xml');
  expect(sitemapRes.status()).toBe(200);
  const sitemap = await sitemapRes.text();
  expect(sitemap).toContain('<urlset');
  expect(sitemap).not.toContain('dheerajcarpentercreatedadmin');
  expect(sitemap).not.toContain('/history');

  for (const asset of ['/ads.txt', '/og-image.svg', '/error-404.html', '/error-500.html', '/icons/icon.svg', '/sw.js']) {
    expect((await request.get(asset)).status(), asset).toBe(200);
  }
});

test('mobile viewport 320px has no horizontal overflow on Home and 404', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  for (const route of ['/', '/404', '/privacy']) {
    await page.goto(route);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(overflow, route).toBe(false);
  }
});
