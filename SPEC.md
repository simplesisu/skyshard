# Skyshard: specification

An original voxel game in the browser. You wake on a floating island high above a cloud sea. Twelve
**sky shards** (glowing crystal blocks) are scattered over the islands. Mine them, carry them back and
socket them into the **beacon** on the start island. Twelve shards lights the beacon: you win.
You can mine any block, place blocks from your inventory to bridge gaps, and glide between islands.

Plain ES modules, no build step, no CDN. `three` resolves through the import map in `index.html` to
`./vendor/three.module.js`. Everything must work when the folder is served statically
(`python3 -m http.server`).

## Module contracts (exact exports; the tests import these)

### `src/blocks.js`
```js
export const AIR = 0, STONE = 1, DIRT = 2, GRASS = 3, SAND = 4, WOOD = 5, LEAF = 6, SHARD = 7, BEACON = 8, PLANK = 9;
export const BLOCKS   // array indexed by id: { id, name, color: 0xRRGGBB, solid: bool, emissive: bool }
export function isSolid(id)   // true for every id except AIR
```
SHARD and BEACON are emissive. Colours are your choice but every block must have a distinct colour.

### `src/noise.js`
```js
export function createNoise(seed)  // returns { noise2(x, y), noise3(x, y, z) }, values in [-1, 1]
```
Deterministic for a given seed, different for different seeds, continuous (neighbouring samples at
distance 0.01 differ by less than 0.05). Simplex or gradient noise, seeded PRNG (e.g. mulberry32).

### `src/world.js`
```js
export const CHUNK = 32;                       // chunk edge in blocks
export const WORLD = { minCX: -4, maxCX: 3, minCY: 0, maxCY: 3, minCZ: -4, maxCZ: 3 };  // inclusive chunk bounds
export function chunkIndex(x, y, z)            // local coords -> x + z*CHUNK + y*CHUNK*CHUNK
export class World {
  constructor(seed)
  seed
  getBlock(x, y, z)          // world coords (integers); AIR outside WORLD bounds; generates chunk lazily
  setBlock(x, y, z, id)      // no-op outside bounds; marks the chunk dirty
  getChunk(cx, cy, cz)       // Uint8Array(CHUNK**3), generated on first access
  dirtyChunks()              // array of "cx,cy,cz" keys changed since last clearDirty()
  clearDirty()
  spawn                      // { x, y, z }: standing position on the start island (feet), air at feet and head, solid below
  beacon                     // { x, y, z }: the BEACON block, on the start island within 8 blocks of spawn
  shards                     // array of 12 { x, y, z }: SHARD block positions, each on a different island or far apart (>= 24 blocks pairwise)
}
```
Terrain: floating islands between y = 24 and y = 110. Islands are 3D-noise blobs with a flat-ish top
(GRASS on top, DIRT 3 below, STONE under), tapering downwards like carrots. A few trees (WOOD trunk,
LEAF canopy). The start island is guaranteed at the world centre (x≈0, z≈0). Generation must be
deterministic for a seed. Each shard sits on an island surface: solid block below, at least 4 air blocks straight above.

### `src/mesher.js`
```js
export function meshChunk(world, cx, cy, cz)
// -> { positions: Float32Array, normals: Float32Array, colors: Float32Array, indices: Uint32Array, quads: number }
```
Greedy meshing: coplanar adjacent faces of the **same block id** merge into one quad. Faces between two
solid blocks are not emitted (including across chunk borders: look up neighbours through the world).
Every quad = 4 vertices, 6 indices. Vertex colours = block colour × ambient occlusion (0.5..1.0).
Positions in world coordinates.

### `src/raycast.js`
```js
export function raycast(origin, dir, maxDist, isSolidAt)
// origin/dir: {x,y,z}; dir need not be normalised; isSolidAt(x,y,z) -> bool on integer cells
// -> null, or { x, y, z, nx, ny, nz, dist }: first solid cell hit and the face normal you entered through
```
Amanatides–Woo voxel traversal. If the origin cell is solid, return it with normal 0,0,0 and dist 0.

### `src/physics.js`
```js
export const GRAVITY = 28, PLAYER = { w: 0.6, h: 1.8 };
export function step(body, dt, isSolidAt)
// body: { x, y, z, vx, vy, vz, onGround, gliding }  (x,z = centre, y = feet)
// mutates and returns body: applies gravity (gliding: fall speed capped at 3 blocks/s),
// moves axis by axis, resolves collisions against solid cells, zeroes the blocked velocity,
// sets onGround when landing. dt is clamped to 0.05.
```

### `src/main.js` (browser only)
Boots the game in `#app`. Renderer: `THREE.WebGLRenderer` with one mesh per chunk (rebuild dirty
chunks), hemisphere + directional light, fog, gradient sky, a cloud sea plane below the islands,
day/night cycle (one full day = 4 minutes). Emissive shards and beacon glow and pulse.

Controls: click to lock the pointer; WASD move; Space jump; hold Space in the air to glide; mouse look;
left click mine; right click place selected block; 1–5 select hotbar; E socket shards when within
4 blocks of the beacon. Falling below y = 0 respawns you at spawn.

HUD (DOM, not canvas): crosshair, hotbar with counts, shard counter `Shards: n / 12`, beacon progress,
FPS, a compass arrow pointing at the nearest remaining shard, and the win screen.

Test hook, always present: `window.__game` with
```js
{ ready: bool, fps: number, world, player /* the physics body */, inventory /* { [blockId]: count } */,
  selected /* block id */, shardsCollected, shardsSocketed, won: bool, chunkMeshes: number,
  teleport(x, y, z), lookAt(x, y, z), mine() /* mines the block under the crosshair, returns hit or null */,
  place() /* places selected block, returns placed position or null */, socket() /* E */,
  setTime(t /* 0..1, 0.5 = noon */) }
```

### Build stats panel
`evidence/stats.json` is written by the orchestrator (never by you). Press `B` or the "How this was
built" button on the title screen to show it: model, engine, quant, hardware, power caps, number of
contracts, total generated tokens, wall time, mean and peak decode tok/s, and a per-contract table.

## DOM ids (the browser tests use these)
`#app` (canvas container) · `#title` title screen with `#btn-play` and `#btn-stats` ("How this was built") ·
`#hud` · `#crosshair` · `#hotbar` with exactly 5 `.slot` children, the selected one has class `selected` ·
`#hud-shards` text exactly `Shards: <collected> / 12` · `#hud-beacon` text `Beacon: <socketed> / 12` ·
`#fps` · `#compass` · `#win` (hidden until won) · `#stats` panel (hidden until B or `#btn-stats`), it contains a
`<table id="stats-table">` with one `<tbody>` row per contract.
Hotbar slots 1–5 hold: DIRT, STONE, PLANK, SAND, LEAF. Mined blocks of any id go into `inventory`.
`shardsCollected` counts shards mined and not yet socketed; `socket()` moves all carried shards into the beacon
when the player is within 4 blocks of it. Keyboard movement works with or without pointer lock.
The world is generated before `ready` becomes true; the title screen does not block `ready`.
Camera (eye) = player feet + 1.6. `lookAt` aims the camera; `mine`/`place` cast from the eye along the view
direction with reach 6 blocks. `place` puts the block in the air cell in front of the hit face (hit + normal),
refuses if that cell overlaps the player, and uses one item from the inventory. `teleport` sets position and zeroes
velocity. The stats panel prints `total_tokens` formatted with `toLocaleString('en-US')` (e.g. `123,456`).

## Polish additions (contracts 09-10)
- Islands: at least 8 separate islands (4-connected land columns >= 40), the largest <= 35% of all land, land share
  12-55% of the map, the start island >= 300 columns, shards spread over >= 6 islands. Gaps are crossed by gliding
  or by bridging with blocks.
- `__game.particles` = live particle count (mining bursts, expire within 2 s); `__game.sfx` = number of sound
  effects played (WebAudio, synthesized, no audio files); `__game.camera` = the THREE camera (FOV widens while gliding).
- The stats panel fits the viewport at 320/768/1440 px wide and scrolls inside itself; the page never scrolls sideways.

## PWA and mobile (contracts 11-12)
- Installable PWA: `manifest.webmanifest` (name "Skyshard", short_name, start_url, scope, display standalone or
  fullscreen, orientation landscape, theme/background colours, PNG icons 192 and 512 plus one `maskable`),
  `<meta name="theme-color">`, `<link rel="apple-touch-icon">`, viewport meta with `viewport-fit=cover`.
  Icons are real PNG files in `icons/`, generated by a script you write in `tools/make-icons.mjs` (Node, no deps).
- `sw.js` service worker: precaches every file the game needs (index.html, manifest, icons, all of src/, vendor/,
  evidence/stats.json) with a versioned cache name; cache-first for app files, network-first for stats.json; old
  caches removed on activate. The game boots fully offline after one online visit.
- Touch mode (`__game.touch` true when `matchMedia('(pointer: coarse)')` matches): `#touch-controls` overlay with
  `#joystick` (left, virtual stick, move), `#look-zone` (right half, drag to look), buttons `#btn-jump` (hold = glide),
  `#btn-mine`, `#btn-place`, `#btn-socket`. All controls use Pointer Events and accept `pointerType: 'touch'`
  (multi-touch: track by pointerId). Buttons >= 44 px, inside the safe area. Hotbar slots are tappable.
  `#btn-play` starts the game without pointer lock in touch mode. `__game.yaw` / `__game.pitch` expose the camera angles.
- `#rotate-hint` is visible only on touch devices in portrait. Desktop shows no touch UI.
- Mobile performance: devicePixelRatio capped at 1.5 on touch devices, fog/draw distance reduced.

## Playtest fixes (contracts 13-14)
- The BEACON block cannot be mined (`mine()` returns null when the hit is the beacon).
- Mouse clicks only act (mine/place/lock) while playing: never while `#title`, `#stats` or `#win` is open. Only
  `#btn-play` (or a click on the canvas while no overlay is open) requests pointer lock.
- Pointer-lock mouse events with |movementX| or |movementY| > 250 are ignored (Chrome lock spike).
- Touch button labels fit inside their buttons.
- Updrafts: `world.updrafts` = array of `{ x, z, y0, y1, r }` (deterministic per seed), `world.updraftAt(x, y, z)` =
  lift strength (> 0 inside the column: horizontal distance <= r and y0 <= y <= y1 + 2, else 0). While airborne
  and gliding inside one, the player rises (vy = +8, capped so feet stay <= y1 + 3). Placed so that, with glide ratio
  5.5:3, every shard island can be reached from the start island and the start island reached back from every shard
  island (see `tests/unit/14-traverse.test.js`). Visual: a translucent swirling particle column per updraft, visible
  from far away; `__game.updraftVisuals` = number of updraft visuals. A soft whoosh sound when entering one.
- Updraft columns are open sky: no solid block within 1.5 blocks of the column axis anywhere from y0 to y1 + 3, and
  at most 2 % solid cells in the full radius. Height y1 - y0 <= 64, sized to the gap it bridges
  (`tests/unit/15-updraft-clear.test.js`). The traversal requirement of gate 14 still holds.
