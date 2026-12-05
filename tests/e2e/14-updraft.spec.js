import { test, expect } from '@playwright/test';
import { boot } from './helpers.js';
test('gliding into an updraft lifts the player; it is visible', async ({ page }) => {
  const errors = await boot(page);
  await page.locator('#btn-play').click();
  const r = await page.evaluate(async () => {
    const g = window.__game, u = g.world.updrafts[0];
    g.teleport(u.x, u.y0 + 3, u.z); g.player.gliding = true;
    const y0 = g.player.y; await new Promise(r => setTimeout(r, 1200));
    return { y0, y1: g.player.y, u, n: g.updraftVisuals };
  });
  expect(r.y1, 'rises inside the column').toBeGreaterThan(r.y0 + 3);
  expect(r.y1).toBeLessThanOrEqual(r.u.y1 + 4);
  expect(r.n, 'one visual per updraft').toBe(await page.evaluate(() => window.__game.world.updrafts.length));
  expect(errors).toEqual([]);
});
