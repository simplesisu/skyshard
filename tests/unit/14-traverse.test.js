import { test } from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../../src/world.js';
import { STONE, DIRT, GRASS, SAND } from '../../src/blocks.js';

// Traversal model (no building): glide ratio 5.5 forward per 3 down, with a 15 % safety margin.
const K = (5.5 / 3) * 0.85;
const GROUND = new Set([STONE, DIRT, GRASS, SAND]);
function islandsOf(w) {
  const N = 256, off = 128, top = new Int16Array(N * N).fill(-1);
  for (let x = 0; x < N; x++) for (let z = 0; z < N; z++) for (let y = 110; y >= 24; y--) if (GROUND.has(w.getBlock(x - off, y, z - off))) { top[x + z * N] = y; break; }
  const comp = new Int32Array(N * N).fill(-1), isl = [];
  for (let i = 0; i < N * N; i++) if (top[i] >= 0 && comp[i] < 0) {
    const id = isl.length, cells = [], st = [i]; comp[i] = id;
    while (st.length) { const j = st.pop(); cells.push([j % N - off, ((j / N) | 0) - off, top[j] + 1]); const x = j % N, z = (j / N) | 0;
      for (const [dx, dz] of [[1,0],[-1,0],[0,1],[0,-1]]) { const a = x + dx, b = z + dz; if (a < 0 || b < 0 || a >= N || b >= N) continue; const k = a + b * N; if (top[k] >= 0 && comp[k] < 0) { comp[k] = id; st.push(k); } } }
    isl.push(cells.filter((_, n) => n % 3 === 0 || cells.length < 60)); // sample: [x, z, feet height]
  }
  return { isl, comp, N, off };
}
const glideOK = (x0, z0, h0, x1, z1, h1) => h0 > h1 && Math.hypot(x1 - x0, z1 - z0) <= (h0 - h1) * K;

for (const seed of [20261205, 1337, 42]) test(`every shard island reachable and returnable by glide + updrafts (seed ${seed})`, () => {
  const w = new World(seed);
  assert.ok(Array.isArray(w.updrafts) && w.updrafts.length >= 4, 'world.updrafts list');
  for (const u of w.updrafts) {
    for (const k of ['x', 'z', 'y0', 'y1', 'r']) assert.equal(typeof u[k], 'number', `updraft.${k}`);
    assert.ok(u.y1 > u.y0 + 8 && u.y1 <= 125 && u.r >= 2 && u.r <= 6);
    assert.ok(w.updraftAt(u.x, (u.y0 + u.y1) / 2, u.z) > 0, 'updraftAt inside the column');
    assert.equal(w.updraftAt(u.x + u.r + 3, (u.y0 + u.y1) / 2, u.z), 0, 'no lift outside the column');
  }
  const { isl, comp, N, off } = islandsOf(w);
  const big = isl.map((c, id) => id).filter(id => isl[id].length >= 8);
  const edge = new Map(big.map(a => [a, new Set()]));
  for (const a of big) for (const b of big) if (a !== b) {
    if (isl[a].some(([x0, z0, h0]) => isl[b].some(([x1, z1, h1]) => glideOK(x0, z0, h0, x1, z1, h1)))) edge.get(a).add(b);
  }
  for (const u of w.updrafts) {               // island -> updraft -> island
    const from = big.filter(a => isl[a].some(([x0, z0, h0]) => glideOK(x0, z0, h0, u.x, u.z, u.y0) || (Math.hypot(x0 - u.x, z0 - u.z) <= u.r && h0 >= u.y0 - 1)));
    const to = big.filter(b => isl[b].some(([x1, z1, h1]) => glideOK(u.x, u.z, u.y1, x1, z1, h1)));
    for (const a of from) for (const b of to) if (a !== b) edge.get(a).add(b);
  }
  const reach = s => { const seen = new Set([s]), q = [s]; while (q.length) for (const n of edge.get(q.shift()) || []) if (!seen.has(n)) { seen.add(n); q.push(n); } return seen; };
  const at = (x, z) => comp[(Math.floor(x) + off) + (Math.floor(z) + off) * N];
  const start = at(w.spawn.x, w.spawn.z);
  const fromStart = reach(start);
  for (const [i, p] of w.shards.entries()) {
    const si = at(p.x, p.z);
    assert.ok(fromStart.has(si), `shard ${i} island reachable from start`);
    assert.ok(reach(si).has(start), `can get back to the beacon from shard ${i}`);
  }
});
