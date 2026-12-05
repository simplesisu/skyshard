// tools/make-icons.mjs — generates the Skyshard PWA icons.
// Pure Node: only node:zlib (PNG deflate) and node:fs (writing files).
// Renders the icon into RGBA pixel buffers: a dark-blue sky gradient with
// stars, a cyan diamond shard floating over a small green-brown floating
// island. Outputs:
//   icons/icon-192.png            192x192
//   icons/icon-512.png            512x512
//   icons/icon-maskable-512.png   512x512, content inside the inner 80 % safe zone
//   icons/apple-touch-icon-180.png 180x180

import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'icons');

// ---------------------------------------------------------------- PNG writer

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}

function encodePNG(width, height, rgba) {
  // Scanlines with filter byte 0 (None).
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0;
    rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;   // bit depth
  ihdr[9] = 6;   // color type RGBA
  ihdr[10] = 0;  // compression
  ihdr[11] = 0;  // filter
  ihdr[12] = 0;  // interlace
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// ---------------------------------------------------------------- raster helpers

const clamp01 = v => Math.max(0, Math.min(1, v));
const mix = (a, b, t) => a + (b - a) * t;
function mixRGB(c1, c2, t) {
  return [mix(c1[0], c2[0], t), mix(c1[1], c2[1], t), mix(c1[2], c2[2], t)];
}
// Smooth edge coverage from a signed distance (d < 0 inside), 1 px transition.
const cover = d => clamp01(0.5 - d);

// Deterministic star field.
function hash2(x, y) {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = ((h ^ (h >>> 13)) * 1274126177) | 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

// ---------------------------------------------------------------- the icon

function renderIcon(N, { maskable = false } = {}) {
  const buf = Buffer.alloc(N * N * 4);
  // Content scale: maskable keeps everything inside the inner 80 % safe zone.
  const S = maskable ? 0.8 : 1.0;
  // Map pixel (px,py) -> normalized design coords (u,v) in [0,1], centered.
  const toU = px => 0.5 + (px / N - 0.5) / S;
  const toV = py => 0.5 + (py / N - 0.5) / S;

  // Palette
  const SKY_TOP = [10, 18, 48];      // deep night blue
  const SKY_BOT = [26, 42, 88];       // horizon blue
  const GRASS = [88, 158, 74];
  const GRASS_DK = [58, 112, 52];
  const DIRT = [110, 78, 50];
  const DIRT_DK = [78, 54, 36];
  const SHARD_LT = [150, 245, 255];
  const SHARD_MID = [64, 214, 236];
  const SHARD_DK = [24, 150, 190];

  // Island geometry (design coords)
  const islCX = 0.5, islTopY = 0.60;
  const islRX = 0.24, islRY = 0.055;         // grass ellipse
  const tipY = 0.84;                          // dirt tip
  // Shard geometry
  const shCX = 0.5, shCY = 0.36, shHW = 0.085, shHH = 0.135;

  for (let py = 0; py < N; py++) {
    const v = toV(py);
    for (let px = 0; px < N; px++) {
      const u = toU(px);
      let r, g, b, a = 1;

      // --- sky gradient (always full-bleed, even for maskable)
      const grad = clamp01((v - 0.0) / 1.0);
      [r, g, b] = [mix(SKY_TOP[0], SKY_BOT[0], grad), mix(SKY_TOP[1], SKY_BOT[1], grad), mix(SKY_TOP[2], SKY_BOT[2], grad)];

      // --- stars (upper two thirds of the design area)
      if (v < 0.62 && u > 0.04 && u < 0.96) {
        const cell = 46;
        const cx = Math.floor(u * N / cell), cy = Math.floor(v * N / cell);
        const h = hash2(cx, cy);
        if (h > 0.90) {
          const sx = (cx + 0.2 + 0.6 * hash2(cx + 7, cy + 3)) * cell / N;
          const sy = (cy + 0.2 + 0.6 * hash2(cx + 11, cy + 5)) * cell / N;
          const d = Math.hypot(u - sx, v - sy) * N;
          const bright = 0.5 + 0.5 * hash2(cx + 13, cy + 17);
          const tw = cover(d - 0.7) * bright * (1 - clamp01((v - 0.45) / 0.17));
          r = mix(r, 220, tw); g = mix(g, 228, tw); b = mix(b, 255, tw);
        }
      }

      // --- shard glow (radial cyan halo behind the shard)
      {
        const dglow = Math.hypot((u - shCX) / 1.4, v - shCY);
        const glow = Math.max(0, 1 - dglow / 0.26);
        const glow2 = glow * glow * 0.30;
        r = mix(r, SHARD_MID[0], glow2); g = mix(g, SHARD_MID[1], glow2); b = mix(b, SHARD_MID[2], glow2);
      }

      // --- floating island: dirt body (tapered) then grass cap
      {
        // Dirt: region between the grass ellipse bottom and the tip.
        // Left/right edges taper linearly from the ellipse extremes to the tip.
        if (v > islTopY && v < tipY) {
          const t = (v - islTopY) / (tipY - islTopY);          // 0 at grass, 1 at tip
          const halfW = islRX * Math.sqrt(Math.max(0, 1 - t * t)) * (1 - t * 0.15);
          const du = Math.abs(u - islCX) - halfW;               // signed horizontal distance
          const d = Math.max(du, v - tipY) * N;                  // px units; also clipped by tip
          const c = cover(d);
          if (c > 0) {
            const shade = 0.75 + 0.25 * (1 - t);                 // lighter near grass
            let dr = DIRT[0] * shade, dg = DIRT[1] * shade, db = DIRT[2] * shade;
            // subtle strata
            const strata = Math.sin(v * 90 + u * 12) * 0.5 + 0.5;
            const st = 0.9 + 0.1 * strata;
            dr *= st; dg *= st; db *= st;
            r = mix(r, dr, c); g = mix(g, dg, c); b = mix(b, db, c);
          }
        }
        // Grass cap: ellipse at the island top.
        {
          const ex = (u - islCX) / islRX, ey = (v - islTopY) / islRY;
          const q = Math.sqrt(ex * ex + ey * ey);
          const d = (q - 1) * Math.min(islRX, islRY) * N;        // ~signed distance, px units
          const c = cover(d);
          if (c > 0) {
            const topLight = clamp01(0.5 - (v - (islTopY - islRY)) / (islRY * 1.6));
            let gr = mix(GRASS_DK[0], GRASS[0], 0.35 + 0.65 * topLight);
            let gg = mix(GRASS_DK[1], GRASS[1], 0.35 + 0.65 * topLight);
            let gb = mix(GRASS_DK[2], GRASS[2], 0.35 + 0.65 * topLight);
            // a couple of darker grass patches
            const patch = Math.sin(u * 140) * Math.sin(v * 200 + 1.7);
            if (patch > 0.55) { gr *= 0.85; gg *= 0.9; gb *= 0.85; }
            r = mix(r, gr, c); g = mix(g, gg, c); b = mix(b, gb, c);
          }
        }
      }

      // --- cyan diamond shard (rhombus), faceted
      {
        const dx = Math.abs(u - shCX), dy = Math.abs(v - shCY);
        // diamond metric: |dx|/hw + |dy|/hh <= 1 ; signed-ish distance scaled
        const m = dx / shHW + dy / shHH;
        const d = (m - 1) * Math.min(shHW, shHH) * 0.85 * N;    // px units
        const c = cover(d);
        if (c > 0) {
          // facet shading: light from upper-left
          let cr, cg, cb;
          const upperLeft = (u < shCX && v < shCY);
          if (upperLeft) {
            const t = clamp01((m) ); // brighter toward the outer top-left edge
            [cr, cg, cb] = mixRGB(SHARD_MID, SHARD_LT, 0.55 + 0.45 * t);
          } else {
            const t = clamp01(dx / shHW);
            [cr, cg, cb] = mixRGB(SHARD_DK, SHARD_MID, 0.35 + 0.5 * (1 - t));
          }
          // inner highlight line along the vertical axis
          const hl = cover((Math.abs(u - shCX) - 0.004) * N) * cover((shHH - dy) * N);
          cr = mix(cr, 235, hl * 0.7); cg = mix(cg, 252, hl * 0.7); cb = mix(cb, 255, hl * 0.7);
          r = mix(r, cr, c); g = mix(g, cg, c); b = mix(b, cb, c);
        }
      }

      const o = (py * N + px) * 4;
      buf[o] = Math.round(clamp01(r / 255) * 255);
      buf[o + 1] = Math.round(clamp01(g / 255) * 255);
      buf[o + 2] = Math.round(clamp01(b / 255) * 255);
      buf[o + 3] = Math.round(a * 255);
    }
  }
  return buf;
}

// ---------------------------------------------------------------- write files

mkdirSync(OUT, { recursive: true });
const targets = [
  ['icon-192.png', 192, {}],
  ['icon-512.png', 512, {}],
  ['icon-maskable-512.png', 512, { maskable: true }],
  ['apple-touch-icon-180.png', 180, {}],
];
for (const [name, size, opts] of targets) {
  const png = encodePNG(size, size, renderIcon(size, opts));
  writeFileSync(join(OUT, name), png);
  console.log(`icons/${name}  ${size}x${size}  ${png.length} bytes`);
}