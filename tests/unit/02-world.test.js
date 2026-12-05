import { test } from 'node:test';
import assert from 'node:assert/strict';
import { World, CHUNK, WORLD, chunkIndex } from '../../src/world.js';
import { AIR, SHARD, BEACON, GRASS, isSolid } from '../../src/blocks.js';

const w = new World(1337);
test('constants', () => {
  assert.equal(CHUNK, 32);
  assert.deepEqual(WORLD, { minCX: -4, maxCX: 3, minCY: 0, maxCY: 3, minCZ: -4, maxCZ: 3 });
  assert.equal(chunkIndex(1, 2, 3), 1 + 3 * 32 + 2 * 1024);
});
test('chunk array and bounds', () => {
  const c = w.getChunk(0, 1, 0);
  assert.ok(c instanceof Uint8Array); assert.equal(c.length, 32 ** 3);
  assert.equal(w.getBlock(0, -1, 0), AIR); assert.equal(w.getBlock(0, 200, 0), AIR); assert.equal(w.getBlock(500, 50, 0), AIR);
  assert.equal(w.getBlock(10, 40, 10), c[chunkIndex(10, 8, 10)]);
});
test('deterministic', () => {
  const w2 = new World(1337), w3 = new World(99);
  let same = 0, differ = 0;
  for (let x = -60; x < 60; x += 7) for (let y = 20; y < 112; y += 5) for (let z = -60; z < 60; z += 7) {
    if (w.getBlock(x, y, z) === w2.getBlock(x, y, z)) same++; else assert.fail('not deterministic');
    if (w.getBlock(x, y, z) !== w3.getBlock(x, y, z)) differ++;
  }
  assert.ok(differ > 20, 'seed matters');
});
test('floating islands: solids only between y 24 and 110, islands exist', () => {
  let solids = 0, grass = 0;
  for (let x = -128; x < 128; x += 3) for (let z = -128; z < 128; z += 3) for (let y = 0; y < 128; y++) {
    const b = w.getBlock(x, y, z);
    if (isSolid(b)) { solids++; assert.ok(y >= 24 && y <= 110, `solid at y=${y}`); if (b === GRASS) grass++; }
  }
  assert.ok(solids > 5000, `enough land (${solids})`); assert.ok(grass > 300, `grass tops (${grass})`);
  let openColumns = 0;
  for (let x = -128; x < 128; x += 8) for (let z = -128; z < 128; z += 8) {
    let any = false; for (let y = 0; y < 128; y++) if (isSolid(w.getBlock(x, y, z))) { any = true; break; }
    if (!any) openColumns++;
  }
  assert.ok(openColumns > 100, `sky gaps between islands (${openColumns})`);
});
test('spawn, beacon, shards', () => {
  const s = w.spawn;
  assert.ok(Math.abs(s.x) < 16 && Math.abs(s.z) < 16, 'spawn near centre');
  const fx = Math.floor(s.x), fy = Math.floor(s.y), fz = Math.floor(s.z);
  assert.equal(w.getBlock(fx, fy, fz), AIR); assert.equal(w.getBlock(fx, fy + 1, fz), AIR);
  assert.ok(isSolid(w.getBlock(fx, fy - 1, fz)), 'ground under spawn');
  const b = w.beacon;
  assert.equal(w.getBlock(b.x, b.y, b.z), BEACON);
  assert.ok(Math.hypot(b.x - s.x, b.z - s.z) <= 8, 'beacon near spawn');
  assert.equal(w.shards.length, 12);
  for (const p of w.shards) {
    assert.equal(w.getBlock(p.x, p.y, p.z), SHARD);
    for (let dy = 1; dy <= 4; dy++) assert.equal(w.getBlock(p.x, p.y + dy, p.z), AIR, 'open sky above shard');
    assert.ok(isSolid(w.getBlock(p.x, p.y - 1, p.z)), 'shard rests on ground');
  }
  for (let i = 0; i < 12; i++) for (let j = i + 1; j < 12; j++) {
    const a = w.shards[i], c = w.shards[j];
    assert.ok(Math.hypot(a.x - c.x, a.y - c.y, a.z - c.z) >= 24, 'shards spread out');
  }
});
test('setBlock + dirty', () => {
  const v = new World(5); v.getChunk(0, 1, 0); v.clearDirty();
  v.setBlock(3, 40, 3, SHARD);
  assert.equal(v.getBlock(3, 40, 3), SHARD);
  assert.deepEqual(v.dirtyChunks(), ['0,1,0']);
  v.clearDirty(); assert.deepEqual(v.dirtyChunks(), []);
  v.setBlock(9999, 40, 3, SHARD); assert.deepEqual(v.dirtyChunks(), []);
});
