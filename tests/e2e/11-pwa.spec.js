import { test, expect } from '@playwright/test';
import { boot } from './helpers.js';

test('installable PWA: manifest, icons, meta', async ({ page }) => {
  await boot(page);
  const href = await page.locator('link[rel="manifest"]').getAttribute('href');
  expect(href).toBeTruthy();
  const m = await page.evaluate(async h => (await fetch(h)).json(), href);
  expect(m.name).toBe('Skyshard'); expect(m.short_name).toBeTruthy();
  expect(['standalone', 'fullscreen']).toContain(m.display);
  expect(m.start_url).toBeTruthy(); expect(m.scope).toBeTruthy();
  expect(m.theme_color).toMatch(/^#[0-9a-fA-F]{6}$/); expect(m.background_color).toMatch(/^#[0-9a-fA-F]{6}$/);
  expect(m.orientation).toBe('landscape');
  for (const size of [192, 512]) {
    const icon = m.icons.find(i => i.sizes === `${size}x${size}` && i.type === 'image/png');
    expect(icon, `png icon ${size}`).toBeTruthy();
    const dim = await page.evaluate(async src => { const im = new Image(); im.src = src; await im.decode(); return [im.naturalWidth, im.naturalHeight]; }, new URL(icon.src, page.url() + '/../' + href).href);
    expect(dim).toEqual([size, size]);
  }
  expect(m.icons.some(i => (i.purpose || '').includes('maskable')), 'a maskable icon').toBe(true);
  await expect(page.locator('meta[name="theme-color"]')).toHaveCount(1);
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveCount(1);
  await expect(page.locator('meta[name="viewport"]')).toHaveAttribute('content', /viewport-fit=cover/);
});

test('service worker caches everything: game boots offline', async ({ page, context }) => {
  await boot(page);
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload();
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, { timeout: 20_000 });
  await page.waitForFunction(() => window.__game?.ready, null, { timeout: 75_000 });
  await context.setOffline(true);
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.reload();
  await page.waitForFunction(() => window.__game?.ready, null, { timeout: 75_000 });
  await page.locator('#btn-stats').click();
  await expect(page.locator('#stats-table tbody tr').first()).toBeVisible();
  expect(errors).toEqual([]);
  await context.setOffline(false);
});
