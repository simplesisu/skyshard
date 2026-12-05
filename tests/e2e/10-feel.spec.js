import { test, expect } from '@playwright/test';
import { boot } from './helpers.js';

test('particles, sound, glide feedback', async ({ page }) => {
  const errors = await boot(page);
  await page.locator('#btn-play').click();
  const r = await page.evaluate(() => {
    const G = window.__game, s = G.world.spawn, fx = Math.floor(s.x), fy = Math.floor(s.y), fz = Math.floor(s.z);
    const sfx0 = G.sfx;
    G.teleport(fx + 0.5, fy + 2, fz + 0.5); G.lookAt(fx + 0.5, fy - 5, fz + 0.5); G.mine();
    return { particles: G.particles, sfx: G.sfx - sfx0 };
  });
  expect(r.particles).toBeGreaterThan(0);
  expect(r.sfx).toBeGreaterThanOrEqual(1);
  await page.waitForTimeout(2500);
  expect(await page.evaluate(() => window.__game.particles), 'particles expire').toBe(0);
  const fov = await page.evaluate(async () => {
    const G = window.__game; const f0 = G.camera.fov;
    G.teleport(G.world.spawn.x, 108, G.world.spawn.z); G.player.gliding = true;
    await new Promise(r => setTimeout(r, 600)); return [f0, G.camera.fov];
  });
  expect(fov[1]).toBeGreaterThan(fov[0]);
  expect(errors).toEqual([]);
});
for (const width of [320, 768, 1440]) test(`stats panel fits at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 640 });
  await boot(page);
  await page.locator('#btn-stats').click();
  const m = await page.evaluate(() => {
    const p = document.querySelector('#stats'), b = p.getBoundingClientRect();
    return { docW: document.documentElement.scrollWidth, winW: innerWidth, top: b.top, bottom: b.bottom, winH: innerHeight,
             scrollable: p.scrollHeight <= p.clientHeight + 1 || ['auto', 'scroll'].includes(getComputedStyle(p).overflowY) };
  });
  expect(m.docW, 'no sideways page scroll').toBeLessThanOrEqual(m.winW);
  expect(m.top).toBeGreaterThanOrEqual(0); expect(m.bottom).toBeLessThanOrEqual(m.winH + 1);
  expect(m.scrollable, 'panel content scrolls inside the panel').toBe(true);
  await page.locator('#stats-table tbody tr').last().scrollIntoViewIfNeeded();
  await expect(page.locator('#stats-table tbody tr').last()).toBeInViewport();
});
