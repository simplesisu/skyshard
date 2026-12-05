import { test, expect } from '@playwright/test';
import { boot } from './helpers.js';

test('HUD, hotbar, win', async ({ page }) => {
  const errors = await boot(page);
  for (const id of ['#hud', '#crosshair', '#hotbar', '#fps', '#compass', '#title', '#btn-play', '#btn-stats']) await expect(page.locator(id)).toHaveCount(1);
  await expect(page.locator('#hotbar .slot')).toHaveCount(5);
  await expect(page.locator('#hud-shards')).toHaveText('Shards: 0 / 12');
  await expect(page.locator('#win')).toBeHidden();
  await page.locator('#btn-play').click();
  await page.keyboard.press('Digit3');
  expect(await page.evaluate(() => window.__game.selected)).toBe(9);
  await expect(page.locator('#hotbar .slot.selected')).toHaveCount(1);
  await expect(page.locator('#hotbar .slot').nth(2)).toHaveClass(/selected/);
  const n = await page.evaluate(() => {
    const G = window.__game; let n = 0;
    for (const p of G.world.shards) {
      G.teleport(p.x + 0.5, p.y + 2, p.z + 0.5); G.lookAt(p.x + 0.5, p.y - 5, p.z + 0.5); G.mine();
      if (G.world.getBlock(p.x, p.y, p.z) === 0) n++;
    }
    return n;
  });
  expect(n).toBe(12);
  await expect(page.locator('#hud-shards')).toHaveText('Shards: 12 / 12');
  await page.evaluate(() => { const b = window.__game.world.beacon; window.__game.teleport(b.x + 2.5, b.y, b.z + 0.5); });
  await page.keyboard.press('KeyE');
  await expect(page.locator('#hud-beacon')).toHaveText('Beacon: 12 / 12');
  expect(await page.evaluate(() => window.__game.won)).toBe(true);
  await expect(page.locator('#win')).toBeVisible();
  expect(errors).toEqual([]);
});
