import { test, expect } from '@playwright/test';

test('auth screen exposes no admin UI and renders cleanly', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));

  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Slip' })).toBeVisible();
  await expect(page.getByRole('button', { name: /continue with google/i })).toBeVisible();

  const body = (await page.textContent('body')) ?? '';
  expect(body.toLowerCase()).not.toContain('ai image enhancer');
  expect(body.toLowerCase()).not.toContain('admin');
  expect(errors).toEqual([]);
});

test('direct access to /dheerajcarpentercreatedadmin returns generic 404 for guests', async ({ page }) => {
  await page.goto('/dheerajcarpentercreatedadmin');
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
  const body = (await page.textContent('body')) ?? '';
  expect(body.toLowerCase()).not.toContain('ai image enhancer');
  expect(body.toLowerCase()).not.toContain('private workspace');
});

test('/admin is never mounted and returns 404', async ({ page }) => {
  await page.goto('/admin');
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
});

test('mobile viewport 320px has no horizontal overflow', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/');
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  );
  expect(overflow).toBe(false);
});
