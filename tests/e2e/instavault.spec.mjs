import { test, expect } from '@playwright/test';

test('opens InstaVault Home directly without forced login', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));

  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Save what inspires you.' })).toBeVisible();
  await expect(page.getByRole('link', { name: /sign in/i })).toBeVisible();

  const body = (await page.textContent('body')) ?? '';
  expect(body.toLowerCase()).not.toContain('universal clipboard');
  expect(body.toLowerCase()).not.toContain('dheerajcarpenter450');
  expect(body.toLowerCase()).not.toContain('admin');
  expect(errors).toEqual([]);
});

test('downloader and history pages are accessible without signing in', async ({ page }) => {
  await page.goto('/downloader');
  await expect(page.getByRole('heading', { name: 'Downloader' })).toBeVisible();
  await page.goto('/history');
  await expect(page.getByRole('heading', { name: 'Download History' })).toBeVisible();
});

test('admin route returns generic 404 when signed out', async ({ page }) => {
  await page.goto('/dheerajcarpentercreatedadmin');
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
});

test('serves PWA manifest, icon, and service worker cleanly', async ({ request }) => {
  const manifestRes = await request.get('/manifest.webmanifest');
  expect(manifestRes.status()).toBe(200);
  const manifest = await manifestRes.json();
  expect(manifest.name).toBe('InstaVault');
  expect(manifest.display).toBe('standalone');
  expect((await request.get('/icons/icon.svg')).status()).toBe(200);
  expect((await request.get('/sw.js')).status()).toBe(200);
});

test('mobile viewport 320px has no horizontal overflow', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/');
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  );
  expect(overflow).toBe(false);
});
