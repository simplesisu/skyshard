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

// Island mask threshold; below this a column has no island.
const MASK_THR = 0.42;
// Trees: about 1 in 120 grass columns, never within 6 blocks of spawn.
const TREE_CHANCE = 1 / 120;
const TREE_SPAWN_CLEARANCE = 6;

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
    this._computeLandmarks();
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

  // Island shape for one column. Returns null (no island) or
  // { top, bottom, thin }. Pure function of (x, z) and the seed -> deterministic.
  _column(x, z) {
    // Island mask: 2D noise plus a strong bonus near the world centre so the
    // start island always exists.
    const base = this.noise.noise2(x / 90, z / 90) * 0.5 + 0.5;   // [0, 1]
    const dCentre = Math.hypot(x, z);
    const bonus = Math.max(0, 1 - dCentre / 110);
    const mask = base * 0.75 + bonus * 0.55;
    if (mask <= MASK_THR) return null;

    // Island top height: another 2D octave, y = 55..95.
    const h = this.noise.noise2(x / 60 + 137.3, z / 60 - 71.9) * 0.5 + 0.5;
    const top = 55 + Math.round(h * 40);

    // Thickness from the mask (tapers to nothing at the island edge -> carrot),
    // underside wobbled with 3D noise so it looks organic.
    const depth = Math.min((mask - MASK_THR) * 100, top - Y_MIN);
    const wobble = this.noise.noise3(x / 26, top * 0.0625, z / 26) * 5;
    let bottom = Math.round(top - depth + wobble);
    if (bottom < Y_MIN) bottom = Y_MIN;

    // Thin island edges get a SAND top.
    const thin = (mask - MASK_THR) < 0.08;
    return { top, bottom, thin };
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