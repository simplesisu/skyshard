// Greedy mesher with per-vertex ambient occlusion.
//
// meshChunk(world, cx, cy, cz) meshes one chunk. The only world interface used
// is world.getBlock(x, y, z); everything else is read from a local cache of
// the chunk plus a 1-block border, so neighbour lookups across chunk borders
// are cheap and work for any world implementation that exposes getBlock.
//
// Output: world-space positions, per-vertex face normals, colours
// (block colour 0..1 RGB * AO factor), triangle indices (two CCW triangles
// per quad, seen from outside) and the quad count. Plain typed arrays.

import { CHUNK } from './world.js';
import { AIR, BLOCKS } from './blocks.js';

// AO level -> brightness multiplier.
const AO_FACTOR = [0.5, 0.7, 0.85, 1.0];

// The six face directions. (u, v, n) is right-handed for every entry
// (u cross v === n), which makes the corner order 0..3 counter-clockwise
// seen from outside the face.
const DIRS = [
  { n: [1, 0, 0],  u: [0, 1, 0], v: [0, 0, 1] }, // +x
  { n: [-1, 0, 0], u: [0, 0, 1], v: [0, 1, 0] }, // -x
  { n: [0, 1, 0],  u: [0, 0, 1], v: [1, 0, 0] }, // +y
  { n: [0, -1, 0], u: [1, 0, 0], v: [0, 0, 1] }, // -y
  { n: [0, 0, 1],  u: [1, 0, 0], v: [0, 1, 0] }, // +z
  { n: [0, 0, -1], u: [0, 1, 0], v: [1, 0, 0] }, // -z
];

// For each direction, the three AO sample offsets (side1, side2, corner) for
// each of the four face-cell corners, expressed as cache-index deltas from
// the face cell. Corner k has tangent offsets (su, sv):
//   su = k === 1 || k === 2 ? 1 : 0,  sv = k >= 2 ? 1 : 0
// and the samples live in the air layer in front of the face:
//   side1  = layer + u * (su ? +1 : -1)
//   side2  = layer + v * (sv ? +1 : -1)
//   corner = layer + u * (su ? +1 : -1) + v * (sv ? +1 : -1)
// Precomputed per direction and corner as [di, dj, dk] deltas.
function cornerSamples(dir) {
  const [nx, ny, nz] = dir.n, [ux, uy, uz] = dir.u, [vx, vy, vz] = dir.v;
  const out = [];
  for (let k = 0; k < 4; k++) {
    const su = (k === 1 || k === 2) ? 1 : -1; // signed u direction of this corner
    const sv = (k === 2 || k === 3) ? 1 : -1; // signed v direction of this corner
    // layer cell delta from the face cell is just n.
    const layer = [nx, ny, nz];
    const du = [ux * su, uy * su, uz * su];
    const dv = [vx * sv, vy * sv, vz * sv];
    out.push([
      [layer[0] + du[0], layer[1] + du[1], layer[2] + du[2]], // side1
      [layer[0] + dv[0], layer[1] + dv[1], layer[2] + dv[2]], // side2
      [layer[0] + du[0] + dv[0], layer[1] + du[1] + dv[1], layer[2] + du[2] + dv[2]], // corner
    ]);
  }
  return out;
}

const DIR_SAMPLES = DIRS.map(cornerSamples);

// Classic 3-neighbour AO rule.
function vertexAO(s1, s2, corner) {
  if (s1 && s2) return 0;
  return 3 - (s1 + s2 + corner);
}

export function meshChunk(world, cx, cy, cz) {
  const S = CHUNK + 2;                 // cache edge (chunk + 1-block border)
  const cache = new Uint8Array(S * S * S);
  const wx0 = cx * CHUNK, wy0 = cy * CHUNK, wz0 = cz * CHUNK;

  // 1. Cache the chunk plus its 1-block border. Cache index (i, j, k) maps to
  // local block (i - 1, j - 1, k - 1); only world.getBlock is ever called.
  // Cache layout: index(i, j, k) = i + j * S + k * S * S.
  for (let i = 0; i < S; i++) {
    for (let j = 0; j < S; j++) {
      const base = i + j * S;
      for (let k = 0; k < S; k++) {
        cache[base + k * S * S] = world.getBlock(wx0 + i - 1, wy0 + j - 1, wz0 + k - 1);
      }
    }
  }

  // Fast skip for empty chunks.
  let any = false;
  for (let i = 0; i < cache.length; i++) if (cache[i] !== AIR) { any = true; break; }
  if (!any) {
    return {
      positions: new Float32Array(0), normals: new Float32Array(0),
      colors: new Float32Array(0), indices: new Uint32Array(0), quads: 0,
    };
  }

  // Block colours as 0..1 RGB, indexed by block id.
  const rgb = BLOCKS.map(b => [((b.color >> 16) & 255) / 255, ((b.color >> 8) & 255) / 255, (b.color & 255) / 255]);

  const positions = [], normals = [], colors = [], indices = [];
  let quads = 0;

  // Mask over one slice: packed entry = blockId | ao0<<4 | ao1<<6 | ao2<<8 | ao3<<10.
  // 0 means "no face" (id 0 with all AO levels irrelevant; AIR never merges
  // because a face requires a solid block).
  const mask = new Int32Array(CHUNK * CHUNK);

  for (let d = 0; d < 6; d++) {
    const { n, u, v } = DIRS[d];
    const samples = DIR_SAMPLES[d];
    // Normal axis index and the tangent axis indices.
    const a = n[0] !== 0 ? 0 : (n[1] !== 0 ? 1 : 2);
    const ua = u[0] !== 0 ? 0 : (u[1] !== 0 ? 1 : 2);
    const va = v[0] !== 0 ? 0 : (v[1] !== 0 ? 1 : 2);
    // Face-plane offset along the normal axis: +1 for the positive face,
    // 0 for the negative face (the face lies on the cell's lower bound).
    const plane = n[a] > 0 ? 1 : 0;

    // Sweep slices along the normal axis. Slice s holds solid cells at
    // local coordinate s on axis a; the mask covers the CHUNK x CHUNK grid
    // of (u, v) positions.
    for (let s = 0; s < CHUNK; s++) {
      // Build the mask.
      let hasFace = false;
      for (let iu = 0; iu < CHUNK; iu++) {
        for (let iv = 0; iv < CHUNK; iv++) {
          // Local coordinates of the face cell: s on axis a, iu on ua, iv on va.
          const lc = [0, 0, 0];
          lc[a] = s; lc[ua] = iu; lc[va] = iv;
          // Cache index of the face cell (cache = local + 1).
          const ci = lc[0] + 1, cj = lc[1] + 1, ck = lc[2] + 1;
          const id = cache[ci + cj * S + ck * S * S];
          const mi = iu + iv * CHUNK;
          if (id === AIR) { mask[mi] = 0; continue; }
          // A face exists where the neighbour in direction n is AIR.
          const ni = ci + n[0], nj = cj + n[1], nk = ck + n[2];
          if (cache[ni + nj * S + nk * S * S] !== AIR) { mask[mi] = 0; continue; }
          hasFace = true;
          // Per-corner AO from the three-neighbour rule in the air layer.
          let entry = id;
          for (let k = 0; k < 4; k++) {
            const [o1, o2, oc] = samples[k];
            const s1 = cache[(ci + o1[0]) + (cj + o1[1]) * S + (ck + o1[2]) * S * S] !== AIR ? 1 : 0;
            const s2 = cache[(ci + o2[0]) + (cj + o2[1]) * S + (ck + o2[2]) * S * S] !== AIR ? 1 : 0;
            const oc3 = cache[(ci + oc[0]) + (cj + oc[1]) * S + (ck + oc[2]) * S * S] !== AIR ? 1 : 0;
            entry |= vertexAO(s1, s2, oc3) << (4 + 2 * k);
          }
          mask[mi] = entry;
        }
      }
      if (!hasFace) continue;

      // 2. Greedy merge: rectangles only where the whole packed entry is
      // equal (same block id AND same four AO values).
      for (let iu = 0; iu < CHUNK; iu++) {
        for (let iv = 0; iv < CHUNK; ) {
          const e = mask[iu + iv * CHUNK];
          if (e === 0) { iv++; continue; }
          // Extend along v (width w).
          let w = 1;
          while (iv + w < CHUNK && mask[iu + (iv + w) * CHUNK] === e) w++;
          // Extend along u (height h) while the whole run matches.
          let h = 1;
          outer:
          while (iu + h < CHUNK) {
            for (let t = 0; t < w; t++) {
              if (mask[(iu + h) + (iv + t) * CHUNK] !== e) break outer;
            }
            h++;
          }
          // Zero the covered cells so they are not emitted twice.
          for (let t = 0; t < h; t++) {
            for (let q = 0; q < w; q++) mask[(iu + t) + (iv + q) * CHUNK] = 0;
          }

          // 3./4. Emit the quad. The face cell at (iu, iv) on slice s is the
          // rectangle's lower corner in world space.
          const id = e & 15;
          const [cr, cg, cb] = rgb[id];
          const ao = [
            (e >> 4) & 3, (e >> 6) & 3, (e >> 8) & 3, (e >> 10) & 3,
          ];
          // Corner offsets along u and v (in blocks): corners 0..3 are
          // (0,0), (h,0), (h,w), (0,w).
          const cu = [0, h, h, 0], cv = [0, 0, w, w];
          const base = quads * 4;
          for (let k = 0; k < 4; k++) {
            const lc = [0, 0, 0];
            lc[a] = s + plane;
            lc[ua] = iu + cu[k];
            lc[va] = iv + cv[k];
            positions.push(wx0 + lc[0], wy0 + lc[1], wz0 + lc[2]);
            normals.push(n[0], n[1], n[2]);
            const f = AO_FACTOR[ao[k]];
            colors.push(cr * f, cg * f, cb * f);
          }
          // Two CCW triangles seen from outside; flip the diagonal when that
          // avoids the anisotropy artefact (ao0+ao2 < ao1+ao3).
          if (ao[0] + ao[2] < ao[1] + ao[3]) {
            indices.push(base + 1, base + 2, base + 3, base + 1, base + 3, base + 0);
          } else {
            indices.push(base + 0, base + 1, base + 2, base + 0, base + 2, base + 3);
          }
          quads++;
          iv += w;
        }
      }
    }
  }

  return {
    positions: Float32Array.from(positions),
    normals: Float32Array.from(normals),
    colors: Float32Array.from(colors),
    indices: Uint32Array.from(indices),
    quads,
  };
}