import { test, expect } from '@playwright/test';
import { boot } from './helpers.js';

test('mine, place, collect, socket, respawn, walk', async ({ page }) => {
  const errors = await boot(page);
  // hover over spawn, mine the block below, then place it back (one synchronous call: no frames in between)
  const r = await page.evaluate(() => {
    const G = window.__game, s = G.world.spawn;
    const fx = Math.floor(s.x), fy = Math.floor(s.y), fz = Math.floor(s.z);
    G.teleport(fx + 0.5, fy + 2, fz + 0.5); G.lookAt(fx + 0.5, fy - 5, fz + 0.5);
    const before = G.world.getBlock(fx, fy - 1, fz);
    const hit = G.mine();
    const after = G.world.getBlock(fx, fy - 1, fz), inv = G.inventory[before] || 0;
    G.selected = before; G.inventory[before] = Math.max(1, G.inventory[before] || 0);
    G.teleport(fx + 0.5, fy + 2, fz + 0.5); G.lookAt(fx + 0.5, fy - 5, fz + 0.5);
    const placed = G.place();
    return { before, hit, after, inv, cell: [fx, fy - 1, fz], placed, now: G.world.getBlock(fx, fy - 1, fz) };
  });
  expect(r.hit).not.toBeNull();
  expect([r.hit.x, r.hit.y, r.hit.z]).toEqual(r.cell);
  expect(r.after).toBe(0);
  expect(r.inv).toBeGreaterThanOrEqual(1);
  expect(r.placed).not.toBeNull();
  expect(r.now).toBe(r.before);
  // shard: collect one and socket it
  const s = await page.evaluate(() => {
    const G = window.__game, p = G.world.shards[0];
    G.teleport(p.x + 0.5, p.y + 2, p.z + 0.5); G.lookAt(p.x + 0.5, p.y - 5, p.z + 0.5);
    G.mine();
    const collected = G.shardsCollected;
    const b = G.world.beacon; G.teleport(b.x + 2.5, b.y, b.z + 0.5); G.socket();
    return { collected, gone: G.world.getBlock(p.x, p.y, p.z), socketed: G.shardsSocketed, carried: G.shardsCollected };
  });
  expect(s.collected).toBe(1); expect(s.gone).toBe(0); expect(s.socketed).toBe(1); expect(s.carried).toBe(0);
  await expect(page.locator('#hud-beacon')).toHaveText('Beacon: 1 / 12');
  // falling out of the world respawns
  await page.evaluate(() => window.__game.teleport(0.5, -3, 0.5));
  await page.waitForTimeout(700);
  expect(await page.evaluate(() => window.__game.player.y)).toBeGreaterThan(20);
  // walking with W
  await page.locator('#app canvas').click({ position: { x: 5, y: 5 } }).catch(() => {});
  const p0 = await page.evaluate(() => { const G = window.__game, s = G.world.spawn; G.teleport(s.x, s.y, s.z); G.lookAt(s.x + 10, s.y + 1.6, s.z); return { x: G.player.x, z: G.player.z }; });
  await page.waitForTimeout(300);
  await page.keyboard.down('KeyW'); await page.waitForTimeout(700); await page.keyboard.up('KeyW');
  const p1 = await page.evaluate(() => ({ x: window.__game.player.x, z: window.__game.player.z }));
  expect(Math.hypot(p1.x - p0.x, p1.z - p0.z)).toBeGreaterThan(0.5);
  expect(errors).toEqual([]);
});
