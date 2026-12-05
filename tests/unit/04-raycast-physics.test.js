import { test } from 'node:test';
import assert from 'node:assert/strict';
import { raycast } from '../../src/raycast.js';
import { step, GRAVITY, PLAYER } from '../../src/physics.js';

const solidSet = s => (x, y, z) => s.has(`${x},${y},${z}`);
test('raycast hits first cell with entry normal', () => {
  const f = solidSet(new Set(['5,0,0', '8,0,0']));
  const h = raycast({ x: 0.5, y: 0.5, z: 0.5 }, { x: 1, y: 0, z: 0 }, 20, f);
  assert.deepEqual([h.x, h.y, h.z, h.nx, h.ny, h.nz], [5, 0, 0, -1, 0, 0]);
  assert.ok(Math.abs(h.dist - 4.5) < 1e-6);
});
test('raycast unnormalised, diagonal, negative, miss, maxDist', () => {
  const f = solidSet(new Set(['0,-3,0']));
  const h = raycast({ x: 0.5, y: 2.5, z: 0.5 }, { x: 0, y: -10, z: 0 }, 20, f);
  assert.deepEqual([h.x, h.y, h.z, h.ny], [0, -3, 0, 1]); assert.ok(Math.abs(h.dist - 4.5) < 1e-6);
  assert.equal(raycast({ x: 0.5, y: 2.5, z: 0.5 }, { x: 0, y: -1, z: 0 }, 3, f), null);
  assert.equal(raycast({ x: 0.5, y: 2.5, z: 0.5 }, { x: 0, y: 1, z: 0 }, 50, f), null);
  const g = solidSet(new Set(['3,3,0']));
  const d = raycast({ x: 0.5, y: 0.5, z: 0.5 }, { x: 1, y: 1, z: 0 }, 20, g);
  assert.ok(d && d.x === 3 && d.y === 3);
  const o = raycast({ x: 3.2, y: 3.2, z: 0.2 }, { x: 1, y: 0, z: 0 }, 5, g);
  assert.deepEqual([o.nx, o.ny, o.nz, o.dist], [0, 0, 0, 0]);
});
test('constants', () => { assert.equal(GRAVITY, 28); assert.deepEqual(PLAYER, { w: 0.6, h: 1.8 }); });
test('falls and lands on a floor', () => {
  const floor = (x, y, z) => y === 9;
  const b = { x: 0.5, y: 15, z: 0.5, vx: 0, vy: 0, vz: 0, onGround: false, gliding: false };
  for (let i = 0; i < 200; i++) step(b, 1 / 60, floor);
  assert.ok(Math.abs(b.y - 10) < 1e-3, `feet on y=10, got ${b.y}`); assert.equal(b.onGround, true); assert.equal(b.vy, 0);
});
test('gliding caps fall speed at 3', () => {
  const b = { x: 0.5, y: 100, z: 0.5, vx: 0, vy: 0, vz: 0, onGround: false, gliding: true };
  for (let i = 0; i < 60; i++) step(b, 1 / 60, () => false);
  assert.ok(b.vy >= -3 - 1e-9, `vy ${b.vy}`); assert.ok(b.vy < -2.5);
});
test('wall blocks horizontal motion; dt clamped', () => {
  const wall = (x, y, z) => y === 9 || x === 3;
  const b = { x: 0.5, y: 10, z: 0.5, vx: 8, vy: 0, vz: 0, onGround: true, gliding: false };
  for (let i = 0; i < 120; i++) { b.vx = 8; step(b, 1 / 60, wall); }
  assert.ok(b.x <= 3 - PLAYER.w / 2 + 1e-6 && b.x > 2.5, `stopped at wall, x=${b.x}`);
  const c = { x: 0.5, y: 50, z: 0.5, vx: 0, vy: 0, vz: 0, onGround: false, gliding: false };
  step(c, 1, () => false);
  assert.ok(c.y > 50 - 28 * 0.05 * 0.05 * 2 - 0.2, 'dt clamped to 0.05');
});
