import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as B from '../../src/blocks.js';
import { createNoise } from '../../src/noise.js';

test('block ids', () => {
  const ids = { AIR: 0, STONE: 1, DIRT: 2, GRASS: 3, SAND: 4, WOOD: 5, LEAF: 6, SHARD: 7, BEACON: 8, PLANK: 9 };
  for (const [k, v] of Object.entries(ids)) assert.equal(B[k], v, k);
});
test('BLOCKS table', () => {
  assert.equal(B.BLOCKS.length, 10);
  B.BLOCKS.forEach((b, i) => { assert.equal(b.id, i); assert.equal(typeof b.name, 'string'); assert.ok(Number.isInteger(b.color)); });
  assert.equal(new Set(B.BLOCKS.map(b => b.color)).size, 10, 'distinct colours');
  assert.equal(B.BLOCKS[B.SHARD].emissive, true); assert.equal(B.BLOCKS[B.BEACON].emissive, true);
  assert.equal(B.BLOCKS[B.STONE].emissive, false);
});
test('isSolid', () => {
  assert.equal(B.isSolid(B.AIR), false);
  for (let i = 1; i < 10; i++) assert.equal(B.isSolid(i), true);
});
test('noise deterministic, seeded, bounded, continuous', () => {
  const a = createNoise(42), b = createNoise(42), c = createNoise(7);
  let diff = 0, min = 1, max = -1;
  for (let i = 0; i < 2000; i++) {
    const x = i * 0.37, y = i * 0.11 - 20, z = i * 0.23 + 5;
    const v = a.noise3(x, y, z);
    assert.equal(v, b.noise3(x, y, z));
    assert.ok(v >= -1 && v <= 1, `range ${v}`);
    min = Math.min(min, v); max = Math.max(max, v);
    if (Math.abs(v - c.noise3(x, y, z)) > 1e-9) diff++;
    assert.ok(Math.abs(v - a.noise3(x + 0.01, y, z)) < 0.05, 'continuous');
    const w = a.noise2(x, z); assert.ok(w >= -1 && w <= 1);
    assert.equal(w, b.noise2(x, z));
  }
  assert.ok(diff > 1500, 'different seeds differ');
  assert.ok(max - min > 0.8, 'uses the range');
});
