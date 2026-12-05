import { test, expect, devices } from '@playwright/test';
import { boot } from './helpers.js';
const dev = name => { const { defaultBrowserType, ...d } = devices[name]; return d; };

test('the beacon cannot be mined', async ({ page }) => {
  const errors = await boot(page);
  const r = await page.evaluate(() => { const g = window.__game, b = g.world.beacon;
    g.teleport(b.x + 0.5, b.y + 2, b.z + 0.5); g.lookAt(b.x + 0.5, b.y - 5, b.z + 0.5);
    const hit = g.mine(); return { hit, block: g.world.getBlock(b.x, b.y, b.z), inv: g.inventory[8] || 0 }; });
  expect(r.hit).toBeNull(); expect(r.block).toBe(8); expect(r.inv).toBe(0);
  expect(errors).toEqual([]);
});
test('clicks on overlays never lock the pointer or mine', async ({ page }) => {
  const errors = await boot(page);
  const inv = () => page.evaluate(() => JSON.stringify(window.__game.inventory));
  await page.evaluate(() => { const g = window.__game, s = g.world.spawn; g.teleport(s.x + .5, s.y + 2, s.z + .5); g.lookAt(s.x + .5, s.y - 5, s.z + .5); });
  const i0 = await inv();
  await page.mouse.click(200, 650); await page.mouse.click(1100, 120);
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => !!document.pointerLockElement), 'title background click must not lock').toBe(false);
  expect(await inv()).toBe(i0);
  await expect(page.locator('#title')).toBeVisible();
  await page.locator('#btn-play').click();
  await expect(page.locator('#title')).toBeHidden();
  // win screen open: canvas clicks do nothing
  await page.evaluate(() => { const g = window.__game; for (const q of g.world.shards) { g.teleport(q.x + .5, q.y + 2, q.z + .5); g.lookAt(q.x + .5, q.y - 5, q.z + .5); g.mine(); }
    const b = g.world.beacon; g.teleport(b.x + 2.5, b.y, b.z + .5); g.socket(); document.exitPointerLock?.(); });
  await expect(page.locator('#win')).toBeVisible();
  await page.evaluate(() => { const g = window.__game, s = g.world.spawn; g.teleport(s.x + .5, s.y + 2, s.z + .5); g.lookAt(s.x + .5, s.y - 5, s.z + .5); });
  const i1 = await inv();
  await page.mouse.click(300, 100); await page.waitForTimeout(300);
  expect(await inv()).toBe(i1);
  expect(errors).toEqual([]);
});
test('a pointer-lock mouse spike does not whip the camera', async ({ page }) => {
  await boot(page);
  await page.locator('#btn-play').click();
  const y0 = await page.evaluate(() => window.__game.yaw);
  await page.evaluate(() => document.dispatchEvent(new MouseEvent('mousemove', { movementX: 900, movementY: 0 })));
  await page.evaluate(() => Object.defineProperty(document, 'pointerLockElement', { configurable: true, get: () => document.querySelector('#app canvas') }));
  await page.evaluate(() => document.dispatchEvent(new MouseEvent('mousemove', { movementX: 900, movementY: 0 })));
  await page.waitForTimeout(200);
  expect(Math.abs((await page.evaluate(() => window.__game.yaw)) - y0), 'single events above 250 px are dropped').toBeLessThan(0.3);
});
test.describe('phone labels', () => {
  test.use(dev('Pixel 7 landscape'));
  test('touch button labels fit inside their buttons', async ({ page }) => {
    await boot(page);
    await page.locator('#btn-play').tap();
    const over = await page.evaluate(() => [...document.querySelectorAll('#touch-controls button')].filter(b => b.scrollWidth > b.clientWidth + 1).map(b => b.id));
    expect(over).toEqual([]);
  });
});
