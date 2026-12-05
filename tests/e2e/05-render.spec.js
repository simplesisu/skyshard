import { test, expect } from '@playwright/test';
import { boot } from './helpers.js';

test('boots, renders chunks, day and night differ, no errors', async ({ page }) => {
  const errors = await boot(page);
  const g = await page.evaluate(() => ({ chunks: window.__game.chunkMeshes, hasWorld: !!window.__game.world, spawn: window.__game.world.spawn }));
  expect(g.hasWorld).toBe(true);
  expect(g.chunks).toBeGreaterThan(20);
  await page.waitForTimeout(2500);
  expect(await page.evaluate(() => window.__game.fps)).toBeGreaterThan(0);
  await page.evaluate(() => { const s = window.__game.world.spawn; window.__game.teleport(s.x, s.y + 6, s.z + 20); window.__game.lookAt(s.x, s.y, s.z); window.__game.setTime(0.5); });
  await page.waitForTimeout(800);
  const day = await page.locator('#app canvas').screenshot();
  await page.evaluate(() => window.__game.setTime(0.0));
  await page.waitForTimeout(800);
  const night = await page.locator('#app canvas').screenshot();
  expect(day.length, 'day frame is a real image, not a flat colour').toBeGreaterThan(30_000);
  expect(Buffer.compare(day, night)).not.toBe(0);
  expect(errors).toEqual([]);
});
