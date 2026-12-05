import { test } from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../../src/world.js';
import { isSolid } from '../../src/blocks.js';

for (const seed of [20261205, 1337, 42]) test(`updraft columns are open sky and sized to their gap (seed ${seed})`, () => {
  const w = new World(seed);
  assert.ok(w.updrafts.length >= 4);
  for (const [i, u] of w.updrafts.entries()) {
    assert.ok(u.y1 - u.y0 <= 64, `updraft ${i} spans ${u.y0}..${u.y1}: too tall, size it to the gap it bridges`);
    const blocked = [];
    for (let y = Math.ceil(u.y0); y <= u.y1 + 3; y++)
      for (let dx = -u.r; dx <= u.r; dx++) for (let dz = -u.r; dz <= u.r; dz++) {
        if (dx * dx + dz * dz > u.r * u.r) continue;
        const x = Math.floor(u.x + dx), z = Math.floor(u.z + dz);
        if (isSolid(w.getBlock(x, y, z))) blocked.push(`${x},${y},${z}`);
      }
    // the player body (0.6 wide) must be able to rise through the centre: no solid cell within 1.5 of the axis
    const core = blocked.filter(k => { const [x, , z] = k.split(',').map(Number); return Math.hypot(x + 0.5 - u.x, z + 0.5 - u.z) <= 1.5; });
    assert.deepEqual(core, [], `updraft ${i} at ${u.x},${u.z} (y ${u.y0}..${u.y1}) is blocked on its axis`);
    assert.ok(blocked.length <= 0.02 * (2 * u.r + 1) ** 2 * (u.y1 + 3 - u.y0), `updraft ${i} column mostly clear (${blocked.length} solid cells)`);
  }
});
