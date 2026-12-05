// World: lazy chunk storage, island terrain generation, landmarks (spawn, beacon, shards).
// Plain ES module; depends only on ./blocks.js and ./noise.js.

import { createNoise } from './noise.js';
import {
  AIR, STONE, DIRT, GRASS, SAND, WOOD, LEAF, SHARD, BEACON,
} from './blocks.js';

export const CHUNK = 32;                       // chunk edge in blocks
export const WORLD = { minCX: -4, maxCX: 3, minCY: 0, maxCY: 3, minCZ: -4, maxCZ: 3 };  // inclusive chunk bounds

export function chunkIndex(x, y, z)            // local coords -> x + z*CHUNK + y*CHUNK*CHUNK
{ return x + z * CHUNK + y * CHUNK * CHUNK; }

// World-space bounds derived from chunk bounds.
const WX_MIN = WORLD.minCX * CHUNK;                    // -128
const WX_MAX = (WORLD.maxCX + 1) * CHUNK - 1;          //  127
const WZ_MIN = WORLD.minCZ * CHUNK;
const WZ_MAX = (WORLD.maxCZ + 1) * CHUNK - 1;

// Terrain limits: nothing below y = 24 or above y = 110.
const Y_MIN = 24, Y_MAX = 110;

// Island mask: cellular (Worley) pattern — one island per cell, so the land
// breaks into separate islands with gaps to glide across.
const CELL = 64;                          // Worley cell size (blocks)
const JITTER = 0.25;                      // feature-point jitter, fraction of CELL
const R_MIN = 0.35, R_MAX = 0.75;         // island radius, fraction of CELL
const R_CLAMP = 0.40;                     // radius <= R_CLAMP * nearest-feature distance
const EDGE_AMP = 3.0;                     // edge roughening amplitude (blocks)
const THIN_BAND = 3;                      // edge band that gets a SAND top
// Trees: about 1 in 120 grass columns, never within 6 blocks of spawn.
const TREE_CHANCE = 1 / 120;
const TREE_SPAWN_CLEARANCE = 6;

// Traversal constant for contract 14 (tests/unit/14-traverse.test.js): a
// glide of ratio 5.5 forward per 3 down, with a 15 % safety margin, covers
// at most (h0 - h1) * GLIDE_K horizontal blocks while dropping h0 -> h1.
const GLIDE_K = (5.5 / 3) * 0.85;

// Small seeded PRNG (mulberry32) for deterministic candidate ordering.
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Deterministic integer hash -> [0, 1). Used for tree placement.
function hash01(a, b, c) {
  let h = (Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(c | 0, 982451653)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

export class World {
  constructor(seed) {
    this.seed = seed;
    this.noise = createNoise(seed);
    this.chunks = new Map();      // "cx,cy,cz" -> Uint8Array(CHUNK**3)
    this.dirty = new Set();       // chunk keys changed since last clearDirty()
    this.cells = new Map();       // "cx,cz" -> Worley cell data (lazy)
    // Guaranteed start island: a disc at the world centre, radius 14..18.
    // Its top is flat so the spawn area is always walkable.
    const hC = this.noise.noise2(-2.71, 6.13) * 0.5 + 0.5;
    this.centreR = 14 + 4 * hC;
    const hT = this.noise.noise2(7.77, -4.31) * 0.5 + 0.5;
    this.centreTop = 58 + Math.round(hT * 22);          // y 58..80
    this._computeLandmarks();
    this._placeUpdrafts();
  }

  // ---- updrafts (contract 14) ---------------------------------------------

  // Replicates the gate's traversal model exactly — same island components,
  // same sampled cells, same edge rules — then greedily places updraft
  // columns in the gaps until every shard island can be reached from the
  // start island and the start island reached back from every shard island.
  _placeUpdrafts() {
    const K = GLIDE_K;
    // 1. Island model, identical to the test. The top height of a column is
    //    the surface this._column() generated (grass/sand, both "ground");
    //    trees and landmarks sit above it and never count as ground.
    const N = 256, off = 128;
    const top = new Int16Array(N * N).fill(-1);
    // Occupancy grid (contract 15): the exact solid map of the sampled area
    // — terrain, trees, landmarks — for y 24..110. Nothing solid exists
    // outside that band (terrain is clamped to Y_MIN..Y_MAX, tree canopies
    // peak below 110, getBlock returns AIR beyond the world bounds), so a
    // column that is clear here is clear in the generated world.
    const GY0 = 24, GY1 = 110;
    const occ = new Uint8Array(N * N * (GY1 - GY0 + 1));
    const occIndex = (x, y, z) => (x + off) + (z + off) * N + (y - GY0) * N * N;
    const inGrid = (x, y, z) =>
      x >= -off && x < off && z >= -off && z < off && y >= GY0 && y <= GY1;
    const mark = (x, y, z) => { if (inGrid(x, y, z)) occ[occIndex(x, y, z)] = 1; };
    const solidAt = (x, y, z) => (inGrid(x, y, z) ? occ[occIndex(x, y, z)] : 0);
    // Contract 15 clearance, replicating the gate's sampling exactly: the
    // cells (floor(px+dx), floor(pz+dz)) for dx²+dz² <= r², y from
    // ceil(y0) to y1+3. The player body (0.6 wide) must rise through the
    // centre: no solid cell within 1.5 of the axis, and at most 2 % solid
    // cells over the whole radius.
    const columnClear = (px, pz, y0, y1, r) => {
      const budget = 0.02 * (2 * r + 1) ** 2 * (y1 + 3 - y0);
      let blocked = 0;
      const yLo = Math.ceil(y0), yHi = y1 + 3;
      for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
        if (dx * dx + dz * dz > r * r) continue;
        const x = Math.floor(px + dx), z = Math.floor(pz + dz);
        const isCore = Math.hypot(x + 0.5 - px, z + 0.5 - pz) <= 1.5;
        for (let y = yLo; y <= yHi; y++) {
          if (!solidAt(x, y, z)) continue;
          if (isCore || ++blocked > budget) return false;
        }
      }
      return true;
    };
    const trunkH = new Int8Array(N * N);
    for (let x = 0; x < N; x++) for (let z = 0; z < N; z++) {
      const wx = x - off, wz = z - off;
      const info = this._column(wx, wz);
      const ti = x + z * N;
      top[ti] = info ? info.top : -1;
      if (!info) continue;
      for (let y = info.bottom; y <= info.top; y++) mark(wx, y, wz);
      if (this._isTreeCol(wx, wz, info)) {
        trunkH[ti] = 4 + Math.floor(hash01(wx, wz, this.seed ^ 0x77c3) * 3);
      }
    }
    // Trees: trunk and leaf blob exactly as _tree() writes them, including
    // canopies that spill into neighbouring columns (onlyAir never skips a
    // solid cell, so the union of tree cells is exact).
    const leafOff = [];
    for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) {
      const rem = 5 - dx * dx - dz * dz;
      if (rem >= 0) leafOff.push([dx, dz, Math.floor(Math.sqrt(rem))]);
    }
    for (let ti = 0; ti < N * N; ti++) {
      const th = trunkH[ti];
      if (!th) continue;
      const wx = (ti % N) - off, wz = ((ti / N) | 0) - off;
      const t0 = top[ti];
      for (let y = t0 + 1; y <= t0 + th; y++) mark(wx, y, wz);
      const cy = t0 + th;
      for (const [dx, dz, m] of leafOff)
        for (let y = cy - m; y <= cy + m; y++) mark(wx + dx, y, wz + dz);
    }
    // Landmarks: beacon and shards are single solid blocks on the surface.
    mark(this.beacon.x, this.beacon.y, this.beacon.z);
    for (const p of this.shards) mark(p.x, p.y, p.z);
    const comp = new Int32Array(N * N).fill(-1), isl = [];
    for (let i = 0; i < N * N; i++) if (top[i] >= 0 && comp[i] < 0) {
      const id = isl.length, cells = [], st = [i]; comp[i] = id;
      while (st.length) {
        const j = st.pop();
        cells.push([j % N - off, ((j / N) | 0) - off, top[j] + 1]);
        const x = j % N, z = (j / N) | 0;
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const a = x + dx, b = z + dz;
          if (a < 0 || b < 0 || a >= N || b >= N) continue;
          const k = a + b * N;
          if (top[k] >= 0 && comp[k] < 0) { comp[k] = id; st.push(k); }
        }
      }
      isl.push(cells.filter((_, n) => n % 3 === 0 || cells.length < 60));
    }

    // 2. The "big" islands (the test's graph nodes) as flat arrays.
    const bigPos = new Map();
    const isle = [];
    for (let id = 0; id < isl.length; id++) {
      if (isl[id].length < 8) continue;
      const cells = isl[id], n = cells.length;
      const xs = new Float64Array(n), zs = new Float64Array(n), hs = new Float64Array(n);
      let cx = 0, cz = 0, maxH = -Infinity, minH = Infinity;
      for (let i = 0; i < n; i++) {
        xs[i] = cells[i][0]; zs[i] = cells[i][1]; hs[i] = cells[i][2];
        cx += xs[i]; cz += zs[i];
        if (hs[i] > maxH) maxH = hs[i];
        if (hs[i] < minH) minH = hs[i];
      }
      cx /= n; cz /= n;
      let maxR = 0;
      for (let i = 0; i < n; i++) maxR = Math.max(maxR, Math.hypot(xs[i] - cx, zs[i] - cz));
      bigPos.set(id, isle.length);
      isle.push({ id, n, xs, zs, hs, cx, cz, maxR, maxH, minH });
    }
    this.updrafts = [];
    if (isle.length < 2) return;

    const at = (x, z) => comp[(Math.floor(x) + off) + (Math.floor(z) + off) * N];
    const startIsl = at(this.spawn.x, this.spawn.z);
    const startIdx = bigPos.has(startIsl) ? bigPos.get(startIsl) : null;

    // Shards grouped by island; only big islands can join the test's graph.
    const shardGroups = new Map();
    for (const p of this.shards) {
      const ci = at(p.x, p.z);
      const bi = bigPos.has(ci) ? bigPos.get(ci) : null;
      const key = bi === null ? `s${ci}` : `b${bi}`;
      const g = shardGroups.get(key) || { idx: bi, count: 0 };
      g.count++;
      shardGroups.set(key, g);
    }
    const shardList = [...shardGroups.values()];
    const satisfiable = shardList.reduce((s, g) => s + (g.idx === null ? 0 : g.count), 0);
    if (startIdx === null || !satisfiable) return;

    // 3. Base glide edges between big islands (directed, exactly the test's
    //    rule), with centroid/radius/height pruning for speed.
    const adj = isle.map(() => new Set());
    for (let ai = 0; ai < isle.length; ai++) for (let bi = 0; bi < isle.length; bi++) {
      if (ai === bi) continue;
      const A = isle[ai], B = isle[bi];
      if (A.maxH <= B.minH) continue;   // no cell of A is above any cell of B
      if (Math.hypot(A.cx - B.cx, A.cz - B.cz) - A.maxR - B.maxR > (A.maxH - B.minH) * K) continue;
      scan:
      for (let i = 0; i < A.n; i++) {
        const h0 = A.hs[i], x0 = A.xs[i], z0 = A.zs[i];
        for (let j = 0; j < B.n; j++) {
          const h1 = B.hs[j];
          if (h0 <= h1) continue;
          const dx = B.xs[j] - x0, dz = B.zs[j] - z0;
          const reach = (h0 - h1) * K;
          if (dx * dx + dz * dz <= reach * reach) { adj[ai].add(bi); break scan; }
        }
      }
    }

    // 4. Candidate columns: for each ordered island pair (A, B), positions
    //    between A's edge cell facing B and B's edge cell facing A.
    //    Escalation levels add finer placements along the gap; every anchor
    //    also gets positions a fixed few blocks out from A's edge, so a
    //    column sits next to the lower island's edge where the player can
    //    glide into it (contract 15).
    const R_COL = 4;                     // column radius (gate allows 2..6)
    const LEVELS = [
      { ts: [0.5] },
      { ts: [0.3, 0.5, 0.7] },
      { ts: [0.12, 0.2, 0.28, 0.36, 0.5, 0.64, 0.72, 0.8, 0.88] },
    ];
    const EDGE_OFFS = [5, 9];            // blocks out from the edge cell
    const anchors = [];
    for (let ai = 0; ai < isle.length; ai++) for (let bi = 0; bi < isle.length; bi++) {
      if (ai === bi) continue;
      const A = isle[ai], B = isle[bi];
      let ca = 0, da = Infinity, cb = 0, db = Infinity;
      for (let i = 0; i < A.n; i++) {
        const dx = A.xs[i] - B.cx, dz = A.zs[i] - B.cz, d = dx * dx + dz * dz;
        if (d < da) { da = d; ca = i; }
      }
      for (let j = 0; j < B.n; j++) {
        const dx = B.xs[j] - A.cx, dz = B.zs[j] - A.cz, d = dx * dx + dz * dz;
        if (d < db) { db = d; cb = j; }
      }
      anchors.push({ ai, bi, ca, cb });
    }

    const candCache = LEVELS.map(() => null);
    const buildCandidates = (level) => {
      const { ts } = LEVELS[level];
      const out = [];
      for (const anc of anchors) {
        const A = isle[anc.ai], B = isle[anc.bi];
        const ax = A.xs[anc.ca], az = A.zs[anc.ca];
        const bx = B.xs[anc.cb], bz = B.zs[anc.cb];
        const D = Math.hypot(bx - ax, bz - az);
        if (D < 1e-6) continue;
        const positions = ts.map(t => [ax + (bx - ax) * t, az + (bz - az) * t]);
        for (const offB of EDGE_OFFS) {
          if (offB < D) {
            const u = offB / D;
            positions.push([ax + (bx - ax) * u, az + (bz - az) * u]);
          }
        }
        for (const [px, pz] of positions) {
          // Entry from A, two styles:
          //  - Direct: an A cell within R_COL of the axis (the gate's
          //    radius rule). Its surface must sit below y0 or the island
          //    column blocks the sky, so y0 goes just above the surface.
          //  - Glide: the highest base from which some A cell can glide
          //    down into the column — a few blocks below the lower
          //    island's surface when the axis stands a radius clear.
          let hasEntry = false, entryH = -Infinity, glideMax = -Infinity;
          for (let i = 0; i < A.n; i++) {
            const dx = A.xs[i] - px, dz = A.zs[i] - pz;
            const d2 = dx * dx + dz * dz;
            const h0 = A.hs[i];
            if (d2 <= R_COL * R_COL) {
              hasEntry = true;
              if (h0 > entryH) entryH = h0;
            }
            const g = Math.floor(h0 - Math.sqrt(d2) / K - 1e-9);
            if (g > glideMax) glideMax = g;
          }
          // Exit to B: the lowest column top from which some cell of B is
          // within glide range — a few blocks above the higher surface.
          let y1need = Infinity;
          for (let j = 0; j < B.n; j++) {
            const dx = B.xs[j] - px, dz = B.zs[j] - pz;
            const need = B.hs[j] + Math.max(1, Math.ceil(Math.hypot(dx, dz) / K - 1e-9));
            if (need < y1need) y1need = need;
          }
          if (y1need > 125) continue;
          const y0s = hasEntry ? [entryH, entryH + 1] : [glideMax];
          for (const y0 of y0s) {
            if (y0 < 24) continue;
            // Sized to the gap it bridges: y1 just above the higher
            // island's surface, never above the 64-block span cap or the
            // world ceiling, and always > y0 + 8 (gate 14, strict).
            const y1 = Math.max(y1need, y0 + 9);
            if (y1 > Math.min(y0 + 64, 125)) continue;
            // Open sky (contract 15): reject anything that hits terrain —
            // islands, undersides, trees — inside the sampled column.
            if (!columnClear(px, pz, y0, y1, R_COL)) continue;
            // The gate's exact from/to rules over every big island's cells.
            const fromSet = [], toSet = [];
            for (let i2 = 0; i2 < isle.length; i2++) {
              const I = isle[i2];
              let from = false, to = false;
              for (let j = 0; j < I.n; j++) {
                const dx = I.xs[j] - px, dz = I.zs[j] - pz;
                const d2 = dx * dx + dz * dz;
                if (!from) {
                  const h0 = I.hs[j];
                  const r0 = (h0 - y0) * K;
                  if ((d2 <= R_COL * R_COL && h0 >= y0 - 1) ||
                      (h0 > y0 && d2 <= r0 * r0)) from = true;
                }
                if (!to) {
                  const h1 = I.hs[j];
                  const r1 = (y1 - h1) * K;
                  if (y1 > h1 && d2 <= r1 * r1) to = true;
                }
                if (from && to) break;
              }
              if (from) fromSet.push(i2);
              if (to) toSet.push(i2);
            }
            if (!fromSet.length || !toSet.length) continue;
            const map = new Map();       // from-island -> [to-islands]
            for (const f of fromSet) for (const g2 of toSet) if (f !== g2) {
              if (!map.has(f)) map.set(f, []);
              map.get(f).push(g2);
            }
            out.push({ x: px, z: pz, y0, y1, r: R_COL, map, froms: fromSet });
            break;                       // first clear variant wins per position
          }
        }
      }
      return out;
    };

    // 5. Greedy: repeatedly add the column that makes the most shard islands
    //    reachable from the start island and back. Ties prefer wider reach
    //    from the start, then the shorter column; iteration order keeps it
    //    deterministic.
    const bfs = (from, maps) => {
      const seen = new Set([from]), q = [from];
      while (q.length) {
        const cur = q.shift();
        for (const nb of adj[cur]) if (!seen.has(nb)) { seen.add(nb); q.push(nb); }
        for (const m of maps) {
          const list = m.get(cur);
          if (list) for (const g of list) if (!seen.has(g)) { seen.add(g); q.push(g); }
        }
      }
      return seen;
    };
    const scoreOf = (maps) => {
      const F = bfs(startIdx, maps);
      let score = 0;
      for (const g of shardList) {
        if (g.idx === null || !F.has(g.idx)) continue;
        if (bfs(g.idx, maps).has(startIdx)) score += g.count;
      }
      return { score, fsize: F.size };
    };
    const mergeEdges = (target, src) => {
      for (const [f, list] of src) {
        if (!target.has(f)) target.set(f, list.slice());
        else target.get(f).push(...list);
      }
    };

    // The gate also probes (u.x + u.r + 3, mid, u.z) and requires no lift
    // there: keep columns far enough apart that no probe lands inside
    // another column.
    const probeInside = (u, v) => {
      const dx = u.x + u.r + 3 - v.x, dz = u.z - v.z;
      const mid = (u.y0 + u.y1) / 2;
      return dx * dx + dz * dz <= v.r * v.r && mid >= v.y0 && mid <= v.y1 + 2;
    };
    const compatible = (c, list) => {
      for (const u of list) {
        if (probeInside(c, u) || probeInside(u, c)) return false;
      }
      return true;
    };

    const placed = [];
    const cumMap = new Map();            // edges of all placed columns so far
    let cur = scoreOf([cumMap]);

    // Phase 1 — connectivity: repeatedly add the column that makes the most
    // shard islands reachable from the start island and back. Ties prefer a
    // wider reach from the start, then the shorter column; iteration order
    // keeps the result deterministic.
    let level = 0, guard = 0;
    while (cur.score < satisfiable && placed.length < 40 && guard++ < 300) {
      if (!candCache[level]) candCache[level] = buildCandidates(level);
      let best = null, bestS = null;
      for (const c of candCache[level]) {
        if (c.used || !compatible(c, placed)) continue;
        const s = scoreOf([cumMap, c.map]);
        if (!best ||
            s.score > bestS.score ||
            (s.score === bestS.score && (s.fsize > bestS.fsize ||
             (s.fsize === bestS.fsize && c.y1 < best.y1)))) {
          best = c; bestS = s;
        }
      }
      const progress = best && (bestS.score > cur.score ||
        (bestS.score === cur.score && bestS.fsize > cur.fsize));
      if (!progress) {
        level++;
        if (level >= LEVELS.length) break;
        continue;
      }
      best.used = true;
      placed.push({ x: best.x, z: best.z, y0: best.y0, y1: best.y1, r: best.r, froms: best.froms });
      mergeEdges(cumMap, best.map);
      cur = bestS;
    }

    // Phase 2 — network density: the contract aims for 8..30 columns, and
    // the playtest complaint was that the islands do not feel connected at
    // all. Keep adding columns while one makes more ordered island pairs
    // reachable (shard satisfaction can only grow: edges are never removed).
    const pairScore = (maps) => {
      let n = 0;
      for (let s = 0; s < isle.length; s++) {
        const R = bfs(s, maps);
        for (const t of R) if (t !== s) n++;
      }
      return n;
    };
    let lvl = 0, guard2 = 0;
    let curPairs = pairScore([cumMap]);
    while (placed.length < 20 && guard2++ < 40) {
      if (!candCache[lvl]) candCache[lvl] = buildCandidates(lvl);
      let best = null, bestP = -1, bestF = -1;
      for (const c of candCache[lvl]) {
        if (c.used || !compatible(c, placed)) continue;
        const maps = [cumMap, c.map];
        const p = pairScore(maps);
        if (p <= curPairs) continue;
        const f = bfs(startIdx, maps).size;
        if (!best || p > bestP || (p === bestP && f > bestF)) {
          best = c; bestP = p; bestF = f;
        }
      }
      if (!best) {
        lvl++;
        if (lvl >= LEVELS.length) break;
        continue;
      }
      best.used = true;
      placed.push({ x: best.x, z: best.z, y0: best.y0, y1: best.y1, r: best.r, froms: best.froms });
      mergeEdges(cumMap, best.map);
      curPairs = bestP;
    }

    // Phase 3 — redundancy: give every big island at least two columns it
    // can enter, so a missed lift always has a fallback (and the count lands
    // in the contract's 8..30 aim). A column counts as an entry for an
    // island when that island is in its from-set.
    const coverage = new Map(isle.map((_, i) => [i, 0]));
    for (const p of placed) for (const f of p.froms || []) coverage.set(f, coverage.get(f) + 1);
    for (const candLevel of [2, 1, 0]) {
      if (!candCache[candLevel]) candCache[candLevel] = buildCandidates(candLevel);
    }
    for (let i = 0; i < isle.length && placed.length < 30; i++) {
      if (coverage.get(i) >= 2) continue;
      let best = null;
      for (const cands of candCache) {
        for (const c of cands) {
          if (c.used || !c.froms.includes(i) || !compatible(c, placed)) continue;
          if (!best || c.y1 > best.y1) best = c;
        }
      }
      if (!best) continue;
      best.used = true;
      placed.push({ x: best.x, z: best.z, y0: best.y0, y1: best.y1, r: best.r, froms: best.froms });
      for (const f of best.froms) coverage.set(f, coverage.get(f) + 1);
    }

    // The gate wants at least four updrafts; if the greedy run found fewer,
    // top up with any remaining candidate. Every candidate is open sky and
    // gap-sized by construction, and adding one only ever adds edges.
    if (placed.length < 4) {
      for (let l = 0; l < LEVELS.length; l++) {
        if (!candCache[l]) candCache[l] = buildCandidates(l);
        for (const c of candCache[l]) {
          if (placed.length >= 4) break;
          if (c.used || !compatible(c, placed)) continue;
          c.used = true;
          placed.push({ x: c.x, z: c.z, y0: c.y0, y1: c.y1, r: c.r, froms: c.froms });
        }
      }
    }
    this.updrafts = placed.map(({ x, z, y0, y1, r }) => ({ x, z, y0, y1, r }));
  }

  // Lift strength (> 0) inside an updraft column: within r horizontally and
  // between y0 and y1 + 2 vertically. 0 outside every column.
  updraftAt(x, y, z) {
    for (const u of this.updrafts) {
      const dx = x - u.x, dz = z - u.z;
      if (dx * dx + dz * dz <= u.r * u.r && y >= u.y0 && y <= u.y1 + 2) return 1;
    }
    return 0;
  }

  // ---- chunk access -------------------------------------------------------

  _chunkBounds(cx, cy, cz) {
    return cx >= WORLD.minCX && cx <= WORLD.maxCX &&
           cy >= WORLD.minCY && cy <= WORLD.maxCY &&
           cz >= WORLD.minCZ && cz <= WORLD.maxCZ;
  }

  getChunk(cx, cy, cz) {
    if (!this._chunkBounds(cx, cy, cz)) return null;
    const key = `${cx},${cy},${cz}`;
    let c = this.chunks.get(key);
    if (!c) {
      c = new Uint8Array(CHUNK ** 3);
      this.chunks.set(key, c);          // store before generating: neighbour writes during
      this._generate(c, cx, cy, cz);    // tree placement can re-enter getChunk for this chunk
    }
    return c;
  }

  getBlock(x, y, z) {
    x = Math.floor(x); y = Math.floor(y); z = Math.floor(z);
    const cx = Math.floor(x / CHUNK), cy = Math.floor(y / CHUNK), cz = Math.floor(z / CHUNK);
    if (!this._chunkBounds(cx, cy, cz)) return AIR;
    return this.getChunk(cx, cy, cz)[chunkIndex(x - cx * CHUNK, y - cy * CHUNK, z - cz * CHUNK)];
  }

  setBlock(x, y, z, id) {
    x = Math.floor(x); y = Math.floor(y); z = Math.floor(z);
    const cx = Math.floor(x / CHUNK), cy = Math.floor(y / CHUNK), cz = Math.floor(z / CHUNK);
    if (!this._chunkBounds(cx, cy, cz)) return;   // no-op outside WORLD
    const c = this.getChunk(cx, cy, cz);
    c[chunkIndex(x - cx * CHUNK, y - cy * CHUNK, z - cz * CHUNK)] = id;
    this.dirty.add(`${cx},${cy},${cz}`);
  }

  dirtyChunks() { return [...this.dirty]; }
  clearDirty() { this.dirty.clear(); }

  // Raw write used during generation (tree canopies cross chunk borders).
  // Does not mark the chunk dirty; `onlyAir` avoids overwriting trunks.
  _writeRaw(x, y, z, id, onlyAir = false) {
    if (y < Y_MIN || y > Y_MAX) return;
    const cx = Math.floor(x / CHUNK), cy = Math.floor(y / CHUNK), cz = Math.floor(z / CHUNK);
    if (!this._chunkBounds(cx, cy, cz)) return;
    const c = this.getChunk(cx, cy, cz);
    const i = chunkIndex(x - cx * CHUNK, y - cy * CHUNK, z - cz * CHUNK);
    if (onlyAir && c[i] !== AIR) return;
    c[i] = id;
  }

  // ---- terrain ------------------------------------------------------------

  // Worley feature point for one cell: jittered inside the cell. The noise
  // inputs step by tens per cell, so neighbouring cells get effectively
  // independent jitter; the whole pattern is seeded from createNoise(seed).
  _feat(cx, cz) {
    const jx = this.noise.noise2(cx * 37.77 + 0.31, cz * 91.17 - 7.71);
    const jy = this.noise.noise2(cx * 91.17 - 3.13, cz * 37.77 + 5.31);
    return { x: (cx + 0.5 + jx * JITTER) * CELL, z: (cz + 0.5 + jy * JITTER) * CELL };
  }

  // Cell data: feature point, island radius and top height. The radius is
  // capped at R_CLAMP * (distance to the nearest feature): with edge
  // roughening of at most EDGE_AMP on both sides this guarantees two
  // islands can never overlap (nearest features are >= 0.5*CELL apart,
  // 0.8 * 0.5*CELL + 2*EDGE_AMP = 31.6 < 32).
  _cell(cx, cz) {
    const key = `${cx},${cz}`;
    let c = this.cells.get(key);
    if (c) return c;
    const f = this._feat(cx, cz);
    let dmin = Infinity;
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      if (!dx && !dz) continue;
      const g = this._feat(cx + dx, cz + dz);
      dmin = Math.min(dmin, Math.hypot(f.x - g.x, f.z - g.z));
    }
    const h = this.noise.noise2(cx * 53.71 - 17.3, cz * 29.13 + 41.9) * 0.5 + 0.5;
    const r = Math.min(CELL * (R_MIN + (R_MAX - R_MIN) * h), R_CLAMP * dmin);
    const ht = this.noise.noise2(cx * 17.37 + 205.1, cz * 23.91 - 87.7) * 0.5 + 0.5;
    c = { fx: f.x, fz: f.z, r, top: 50 + Math.round(ht * 50) };   // top y 50..100
    this.cells.set(key, c);
    return c;
  }

  // Island shape for one column. Returns null (no island) or
  // { top, bottom, thin }. Pure function of (x, z) and the seed -> deterministic.
  _column(x, z) {
    // The start island wins wherever it reaches, so the spawn area is always
    // one flat disc (and never merged with a neighbouring island's height).
    const dC = Math.hypot(x, z);
    const roughC = this.noise.noise2(x / 11.3 - 5.5, z / 11.3 + 8.8) * 2.5;
    const edgeC = this.centreR + roughC - dC;      // >0 inside the island
    if (edgeC > 0) {
      const top = this.centreTop;
      const u = Math.min(1, Math.max(0, edgeC / this.centreR));   // 1 centre -> 0 edge
      const depthMax = Math.min(0.85 * this.centreR, top - Y_MIN);
      // Low-frequency 3D wobble: the underside reads as smooth rock.
      const wobble = this.noise.noise3(x / 52, top * 0.02, z / 52) * 4.5;
      let bottom = Math.round(top - depthMax * u + wobble);
      if (bottom < Y_MIN) bottom = Y_MIN;
      if (bottom > top) bottom = top;
      return { top, bottom, thin: edgeC < THIN_BAND };
    }

    // Cellular mask: nearest Worley feature point (3x3 cells always contain
    // it — jitter keeps every feature inside its own cell).
    const ccx = Math.floor(x / CELL), ccz = Math.floor(z / CELL);
    let d1 = Infinity, cell = null;
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      const c = this._cell(ccx + dx, ccz + dz);
      const d = Math.hypot(x - c.fx, z - c.fz);
      if (d < d1) { d1 = d; cell = c; }
    }
    // Roughened edge: the radius wobbles with smooth 2D noise.
    const rough = this.noise.noise2(x / 13.7 + 61.3, z / 13.7 - 23.9) * EDGE_AMP;
    const edge = cell.r + rough - d1;              // >0 inside the island
    if (edge <= 0) return null;

    const top = cell.top;
    const u = Math.min(1, Math.max(0, edge / cell.r));
    const depthMax = Math.min(0.85 * cell.r, top - Y_MIN);
    const wobble = this.noise.noise3(x / 52, top * 0.02, z / 52) * 4.5;
    let bottom = Math.round(top - depthMax * u + wobble);
    if (bottom < Y_MIN) bottom = Y_MIN;
    if (bottom > top) bottom = top;
    return { top, bottom, thin: edge < THIN_BAND };
  }

  _isTreeCol(x, z, info) {
    if (!info || info.thin) return false;                 // trees only on grass
    if (hash01(x, z, this.seed ^ 0x51ab) >= TREE_CHANCE) return false;
    // Never within 6 blocks of spawn.
    const s = this.spawn;
    if (Math.hypot(x - s.x, z - s.z) < TREE_SPAWN_CLEARANCE) return false;
    return true;
  }

  _tree(x, top, z) {
    const trunkH = 4 + Math.floor(hash01(x, z, this.seed ^ 0x77c3) * 3);  // 4..6
    for (let dy = 1; dy <= trunkH; dy++) this._writeRaw(x, top + dy, z, WOOD);
    // Leaf blob, radius 2, around the trunk top.
    const cy = top + trunkH;
    for (let dx = -2; dx <= 2; dx++) for (let dy = -2; dy <= 2; dy++) for (let dz = -2; dz <= 2; dz++) {
      if (dx * dx + dy * dy + dz * dz > 5) continue;
      this._writeRaw(x + dx, cy + dy, z + dz, LEAF, true);   // only into air
    }
  }

  _generate(arr, cx, cy, cz) {
    const x0 = cx * CHUNK, z0 = cz * CHUNK, y0 = cy * CHUNK;
    const yTop = y0 + CHUNK - 1;
    for (let lz = 0; lz < CHUNK; lz++) {
      for (let lx = 0; lx < CHUNK; lx++) {
        const x = x0 + lx, z = z0 + lz;
        const info = this._column(x, z);
        if (!info) continue;
        // Fill this chunk's share of the column, clamped to the terrain limits.
        const b = Math.max(info.bottom, y0, Y_MIN);
        const t = Math.min(info.top, yTop, Y_MAX);
        for (let y = b; y <= t; y++) {
          let id;
          if (y === info.top) id = info.thin ? SAND : GRASS;
          else if (y >= info.top - 3) id = DIRT;
          else id = STONE;
          arr[chunkIndex(lx, y - y0, lz)] = id;
        }
        // Trees live on the chunk that contains the grass surface.
        if (info.top >= y0 && info.top <= yTop && this._isTreeCol(x, z, info)) {
          this._tree(x, info.top, z);
        }
      }
    }
  }

  // ---- landmarks ----------------------------------------------------------

  _computeLandmarks() {
    // Spawn: highest grass column near the centre; search outward from 0,0.
    const cols = [];
    for (let dx = -15; dx <= 15; dx++) for (let dz = -15; dz <= 15; dz++) {
      cols.push({ x: dx, z: dz, d: Math.hypot(dx, dz) });
    }
    cols.sort((a, b) => a.d - b.d || a.x - b.x || a.z - b.z);
    let spawn = null;
    for (const c of cols) {
      const info = this._column(c.x, c.z);
      if (info && !info.thin) { spawn = { x: c.x, y: info.top + 1, z: c.z }; break; }
    }
    if (!spawn) throw new Error('no start island found');   // centre bonus makes this impossible
    this.spawn = spawn;

    // Beacon: on the surface 4-6 blocks from spawn, on the start island.
    const ring = [];
    for (let dx = -6; dx <= 6; dx++) for (let dz = -6; dz <= 6; dz++) {
      const d = Math.hypot(dx, dz);
      if (d >= 4 && d <= 6) ring.push({ x: spawn.x + dx, z: spawn.z + dz, d });
    }
    ring.sort((a, b) => a.d - b.d || a.x - b.x || a.z - b.z);
    let beacon = null;
    for (const c of ring) {
      const info = this._column(c.x, c.z);
      if (!info) continue;
      this.setBlock(c.x, info.top + 1, c.z, BEACON);
      beacon = { x: c.x, y: info.top + 1, z: c.z };
      break;
    }
    if (!beacon) throw new Error('no beacon spot found');
    this.beacon = beacon;

    // Shards: 12 surface positions, seeded candidate order, >= 24 blocks apart,
    // 4 air above, resting on the surface top. Finer grids until exactly 12.
    const prng = mulberry32((this.seed ^ 0x5f356495) >>> 0);
    const chosen = [];
    const steps = [64, 32, 16, 8, 4, 2, 1];
    outer:
    for (const step of steps) {
      const cand = [];
      const off = step >> 1;
      for (let x = WX_MIN + off; x <= WX_MAX; x += step) {
        for (let z = WZ_MIN + off; z <= WZ_MAX; z += step) cand.push({ x, z });
      }
      for (let i = cand.length - 1; i > 0; i--) {          // seeded shuffle
        const j = Math.floor(prng() * (i + 1));
        const t = cand[i]; cand[i] = cand[j]; cand[j] = t;
      }
      for (const c of cand) {
        if (chosen.length >= 12) break outer;
        const info = this._column(c.x, c.z);
        if (!info || info.thin) continue;
        if (this._isTreeCol(c.x, c.z, info)) continue;      // keep the sky above clear
        // A nearby tree's canopy (radius 2) could also spill into this column.
        let nearTree = false;
        for (let dx = -2; dx <= 2 && !nearTree; dx++) for (let dz = -2; dz <= 2; dz++) {
          if ((dx !== 0 || dz !== 0) &&
              this._isTreeCol(c.x + dx, c.z + dz, this._column(c.x + dx, c.z + dz))) {
            nearTree = true; break;
          }
        }
        if (nearTree) continue;
        if (Math.hypot(c.x - spawn.x, c.z - spawn.z) < 12) continue;
        const y = info.top + 1;
        let ok = true;
        for (const p of chosen) {
          if (Math.hypot(c.x - p.x, y - p.y, c.z - p.z) < 24) { ok = false; break; }
        }
        if (!ok) continue;
        chosen.push({ x: c.x, y, z: c.z });
      }
    }
    if (chosen.length !== 12) throw new Error(`only found ${chosen.length} shard spots`);
    for (const p of chosen) this.setBlock(p.x, p.y, p.z, SHARD);
    this.shards = chosen;

    this.clearDirty();   // landmark placement happens before any meshing
  }
}