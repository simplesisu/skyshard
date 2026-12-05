import { test } from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../../src/world.js';
import { isSolid } from '../../src/blocks.js';

// land map: a column is land if it has any solid block; islands = 4-connected land components
function islands(w) {
  const N = 256, off = 128, land = new Uint8Array(N * N);
  for (let x = 0; x < N; x++) for (let z = 0; z < N; z++)
    for (let y = 24; y <= 110; y++) if (isSolid(w.getBlock(x - off, y, z - off))) { land[x + z * N] = 1; break; }
  const comp = new Int32Array(N * N).fill(-1), sizes = [];
  for (let i = 0; i < N * N; i++) if (land[i] && comp[i] < 0) {
    const id = sizes.length; let n = 0; const st = [i]; comp[i] = id;
    while (st.length) { const j = st.pop(); n++; const x = j % N, z = (j / N) | 0;
      for (const [dx, dz] of [[1,0],[-1,0],[0,1],[0,-1]]) { const a = x + dx, b = z + dz; if (a < 0 || b < 0 || a >= N || b >= N) continue;
        const k = a + b * N; if (land[k] && comp[k] < 0) { comp[k] = id; st.push(k); } } }
    sizes.push(n);
  }
  return { sizes, comp, N, off, landCount: land.reduce((s, v) => s + v, 0) };
}
for (const seed of [20261205, 1337, 42]) test(`separate floating islands (seed ${seed})`, () => {
  const w = new World(seed), r = islands(w);
  const big = r.sizes.filter(s => s >= 40);
  assert.ok(big.length >= 8, `at least 8 islands of >= 40 columns, got ${big.length}`);
  assert.ok(Math.max(...r.sizes) <= 0.35 * r.landCount, `largest island ${Math.max(...r.sizes)} of ${r.landCount} land columns`);
  assert.ok(r.landCount >= 0.12 * 256 * 256 && r.landCount <= 0.55 * 256 * 256, `land share ${(r.landCount / 65536).toFixed(2)}`);
  const s = w.spawn, startId = r.comp[(Math.floor(s.x) + r.off) + (Math.floor(s.z) + r.off) * r.N];
  assert.ok(startId >= 0 && r.sizes[startId] >= 300, 'start island has room');
  const shardIslands = new Set(w.shards.map(p => r.comp[(p.x + r.off) + (p.z + r.off) * r.N]));
  assert.ok(shardIslands.size >= 6, `shards spread over >= 6 islands, got ${shardIslands.size}`);
});
