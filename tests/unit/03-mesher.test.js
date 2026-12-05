import { test } from 'node:test';
import assert from 'node:assert/strict';
import { meshChunk } from '../../src/mesher.js';
import { STONE, DIRT, AIR, isSolid } from '../../src/blocks.js';

// minimal world stub: only the getBlock interface is allowed to be used by the mesher
function stub(cells) {
  const m = new Map(cells.map(([x, y, z, id]) => [`${x},${y},${z}`, id]));
  return { getBlock: (x, y, z) => m.get(`${x},${y},${z}`) ?? AIR };
}
function check(r) {
  assert.ok(r.positions instanceof Float32Array && r.normals instanceof Float32Array && r.colors instanceof Float32Array && r.indices instanceof Uint32Array);
  assert.equal(r.positions.length, r.quads * 12); assert.equal(r.normals.length, r.quads * 12);
  assert.equal(r.colors.length, r.quads * 12); assert.equal(r.indices.length, r.quads * 6);
  for (const c of r.colors) assert.ok(c >= 0 && c <= 1);
}
test('single block: 6 quads, world coords', () => {
  const r = meshChunk(stub([[33, 34, 35, STONE]]), 1, 1, 1); check(r);
  assert.equal(r.quads, 6);
  for (let i = 0; i < r.positions.length; i += 3) {
    assert.ok([33, 34].includes(r.positions[i])); assert.ok([34, 35].includes(r.positions[i + 1])); assert.ok([35, 36].includes(r.positions[i + 2]));
  }
});
test('greedy: a 4x1x1 bar of one type is 6 quads', () => {
  const r = meshChunk(stub([0, 1, 2, 3].map(x => [x, 5, 5, STONE])), 0, 0, 0); check(r);
  assert.equal(r.quads, 6);
});
test('greedy: a 3x3 floor is 6 quads', () => {
  const cells = []; for (let x = 0; x < 3; x++) for (let z = 0; z < 3; z++) cells.push([x, 2, z, DIRT]);
  assert.equal(meshChunk(stub(cells), 0, 0, 0).quads, 6);
});
test('different ids do not merge', () => {
  const r = meshChunk(stub([[0, 5, 5, STONE], [1, 5, 5, DIRT]]), 0, 0, 0);
  assert.equal(r.quads, 10);
});
test('hidden faces culled, also across chunk borders', () => {
  // two blocks touching across the x=32 chunk border: chunk 0 only emits 5 faces of its block
  const r = meshChunk(stub([[31, 5, 5, STONE], [32, 5, 5, STONE]]), 0, 0, 0);
  assert.equal(r.quads, 5);
  assert.equal(meshChunk(stub([]), 0, 0, 0).quads, 0);
});
test('normals are unit axis vectors pointing out of the solid', () => {
  const r = meshChunk(stub([[5, 5, 5, STONE]]), 0, 0, 0);
  const seen = new Set();
  for (let q = 0; q < 6; q++) {
    const n = [r.normals[q * 12], r.normals[q * 12 + 1], r.normals[q * 12 + 2]].map(Math.round);
    assert.equal(Math.abs(n[0]) + Math.abs(n[1]) + Math.abs(n[2]), 1); seen.add(n.join());
    let c = 0; for (let v = 0; v < 4; v++) c += r.positions[q * 12 + v * 3 + n.findIndex(k => k !== 0)];
    const want = n.find(k => k !== 0) > 0 ? 6 : 5; // +x face lies on x=6, -x face on x=5
    assert.equal(c / 4, want, `face ${n} lies on the outer side`);
  }
  assert.equal(seen.size, 6);
});
test('ambient occlusion darkens a corner', () => {
  // floor + wall: the floor vertices along the wall are darker than the free ones
  const cells = []; for (let x = 0; x < 3; x++) for (let z = 0; z < 3; z++) cells.push([x, 2, z, STONE]);
  for (let x = 0; x < 3; x++) cells.push([x, 3, 0, STONE]);
  const r = meshChunk(stub(cells), 0, 0, 0);
  const ys = []; // brightness of top-facing vertices at y=3, by z
  for (let v = 0; v < r.positions.length / 3; v++) if (Math.round(r.normals[v * 3 + 1]) === 1 && r.positions[v * 3 + 1] === 3)
    ys.push([r.positions[v * 3 + 2], r.colors[v * 3] + r.colors[v * 3 + 1] + r.colors[v * 3 + 2]]);
  const near = ys.filter(([z]) => z === 1).map(([, c]) => c), far = ys.filter(([z]) => z === 3).map(([, c]) => c);
  assert.ok(near.length && far.length, 'top faces present');
  assert.ok(Math.max(...near) < Math.min(...far), 'occluded vertices darker');
});
