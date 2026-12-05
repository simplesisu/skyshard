# Contract 02: world generation

Read `SPEC.md` section `src/world.js`. Tests: `tests/unit/02-world.test.js` (read it; do not edit it).

Do this, in this order:
1. Create `src/world.js` with `CHUNK`, `WORLD`, `chunkIndex`, class `World` exactly as specified. Chunks live in a
   `Map` keyed `"cx,cy,cz"`, generated lazily in `getChunk`.
2. Terrain in a `generateChunk` helper, per column/voxel, using `createNoise(seed)`:
   - island mask: `noise2(x/90, z/90)` plus a strong bonus near the world centre so the start island always exists;
   - island top height around y = 55..95 from another 2D octave; island thickness from the mask; underside tapers
     downward (carrot shape) using 3D noise so it looks organic; nothing below y = 24 or above y = 110;
   - top layer GRASS, 3 DIRT below, STONE below that; SAND on thin island edges;
   - trees: deterministic hash per column on grass (about 1 in 120 columns, never within 6 blocks of spawn):
     trunk WOOD 4-6 high, LEAF blob radius 2.
3. Landmarks, computed once in the constructor (deterministic):
   - `spawn`: highest grass column at the centre (search outward from 0,0), feet one above the surface;
   - `beacon`: a BEACON block on the surface 4-6 blocks from spawn (set it with setBlock, then clearDirty);
   - `shards`: 12 surface positions, scan candidate island tops in a seeded order, keep one if it is >= 24 blocks
     from all chosen ones and has 4 air above; place SHARD one above the surface top so it rests on ground.
     Keep searching (finer grid) until there are exactly 12.
4. `setBlock` writes into the chunk and records the chunk key in a dirty Set (no-op outside WORLD).
5. Run `./verify.sh 02` until `GATE PASS (02)`, then `./verify.sh 01` still passes. Keep generation fast:
   the whole 8x4x8-chunk world must generate in under 4 s in Node.
6. `git add -A && git commit -m "02: world generation"`. Report.
