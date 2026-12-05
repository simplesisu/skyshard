import { test, expect, devices } from '@playwright/test';
import { boot } from './helpers.js';

// devices[...] carries defaultBrowserType, which may not be set inside a describe group
const dev = name => { const { defaultBrowserType, ...d } = devices[name]; return d; };
async function pointer(page, sel, type, x, y, id = 7) {
  await page.evaluate(([sel, type, x, y, id]) => {
    const el = document.querySelector(sel);
    el.dispatchEvent(new PointerEvent(type, { pointerType: 'touch', pointerId: id, isPrimary: true, clientX: x, clientY: y, bubbles: true, cancelable: true, buttons: type === 'pointerup' ? 0 : 1 }));
  }, [sel, type, x, y, id]);
}
async function centre(page, sel) { const b = await page.locator(sel).boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; }

test.describe('phone, landscape', () => {
  test.use(dev('Pixel 7 landscape'));
  test('touch controls: move, look, jump, mine, place, hotbar', async ({ page }) => {
    const errors = await boot(page);
    await page.locator('#btn-play').tap();
    await expect(page.locator('#touch-controls')).toBeVisible();
    for (const id of ['#joystick', '#look-zone', '#btn-jump', '#btn-mine', '#btn-place', '#btn-socket']) await expect(page.locator(id)).toBeVisible();
    expect(await page.evaluate(() => window.__game.touch)).toBe(true);
    // look: drag on the look zone changes yaw
    const y0 = await page.evaluate(() => window.__game.yaw);
    const [lx, ly] = await centre(page, '#look-zone');
    await pointer(page, '#look-zone', 'pointerdown', lx, ly, 3);
    for (let i = 1; i <= 6; i++) await pointer(page, '#look-zone', 'pointermove', lx + i * 20, ly, 3);
    await pointer(page, '#look-zone', 'pointerup', lx + 120, ly, 3);
    expect(Math.abs((await page.evaluate(() => window.__game.yaw)) - y0)).toBeGreaterThan(0.05);
    // move: push the joystick up for 800 ms
    const p0 = await page.evaluate(() => { const G = window.__game, s = G.world.spawn; G.teleport(s.x, s.y, s.z); G.lookAt(s.x + 10, s.y + 1.6, s.z); return [G.player.x, G.player.z]; });
    await page.waitForTimeout(300);
    const [jx, jy] = await centre(page, '#joystick');
    await pointer(page, '#joystick', 'pointerdown', jx, jy, 4);
    await pointer(page, '#joystick', 'pointermove', jx, jy - 60, 4);
    await page.waitForTimeout(800);
    await pointer(page, '#joystick', 'pointerup', jx, jy - 60, 4);
    const p1 = await page.evaluate(() => [window.__game.player.x, window.__game.player.z]);
    expect(Math.hypot(p1[0] - p0[0], p1[1] - p0[1])).toBeGreaterThan(0.5);
    // jump
    await page.waitForTimeout(400);
    const yA = await page.evaluate(() => window.__game.player.y);
    await page.locator('#btn-jump').tap();
    await page.waitForTimeout(150);
    expect(await page.evaluate(() => window.__game.player.y)).toBeGreaterThan(yA + 0.1);
    // mine + place via buttons
    await page.waitForTimeout(800);
    const cell = await page.evaluate(() => { const G = window.__game, s = G.world.spawn, fx = Math.floor(s.x), fy = Math.floor(s.y), fz = Math.floor(s.z);
      G.teleport(fx + 0.5, fy + 2, fz + 0.5); G.player.gliding = false; G.lookAt(fx + 0.5, fy - 5, fz + 0.5); return [fx, fy - 1, fz]; });
    await page.locator('#btn-mine').tap();
    expect(await page.evaluate(c => window.__game.world.getBlock(...c), cell)).toBe(0);
    await page.evaluate(() => { const G = window.__game, s = G.world.spawn; G.teleport(Math.floor(s.x) + 0.5, Math.floor(s.y) + 2, Math.floor(s.z) + 0.5); G.lookAt(Math.floor(s.x) + 0.5, s.y - 5, Math.floor(s.z) + 0.5); });
    await page.locator('#hotbar .slot').nth(2).tap();
    expect(await page.evaluate(() => window.__game.selected)).toBe(9);
    await page.locator('#btn-place').tap();
    expect(await page.evaluate(c => window.__game.world.getBlock(...c), cell)).toBe(9);
    expect(errors).toEqual([]);
  });
  test('layout fits the phone screen', async ({ page }) => {
    await boot(page);
    await page.locator('#btn-play').tap();
    const r = await page.evaluate(() => {
      const out = { docW: document.documentElement.scrollWidth, docH: document.documentElement.scrollHeight, w: innerWidth, h: innerHeight, off: [] };
      for (const id of ['#hotbar', '#hud-shards', '#hud-beacon', '#compass', '#joystick', '#btn-jump', '#btn-mine', '#btn-place', '#btn-socket']) {
        const b = document.querySelector(id).getBoundingClientRect();
        if (b.left < 0 || b.top < 0 || b.right > innerWidth + 1 || b.bottom > innerHeight + 1) out.off.push(id);
      }
      const bs = [...document.querySelectorAll('#touch-controls button')].map(b => b.getBoundingClientRect());
      out.small = bs.filter(b => b.width < 44 || b.height < 44).length;
      return out;
    });
    expect(r.docW).toBeLessThanOrEqual(r.w); expect(r.docH).toBeLessThanOrEqual(r.h);
    expect(r.off, 'controls inside the screen').toEqual([]);
    expect(r.small, 'touch targets >= 44 px').toBe(0);
  });
});
test.describe('phone, portrait', () => {
  test.use(dev('Pixel 7'));
  test('portrait asks to rotate but stays usable', async ({ page }) => {
    await boot(page);
    await expect(page.locator('#rotate-hint')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
});
test('desktop has no touch controls', async ({ page }) => {
  await boot(page);
  await page.locator('#btn-play').click();
  await expect(page.locator('#touch-controls')).toBeHidden();
  await expect(page.locator('#rotate-hint')).toBeHidden();
  expect(await page.evaluate(() => window.__game.touch)).toBe(false);
});
