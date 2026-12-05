# Contract 01: foundation (blocks, noise, page shell)

Read `SPEC.md` (sections `src/blocks.js`, `src/noise.js`) and `RULES.md` first.

Do this, in this order:
1. Create `src/blocks.js` exactly as specified: ids AIR..PLANK, the `BLOCKS` table (10 entries, distinct colours,
   SHARD and BEACON emissive), `isSolid(id)`. Pick a coherent palette: bright grass, warm dirt, cool stone,
   pale sand, dark wood, deep green leaves, cyan-violet SHARD, gold BEACON, light PLANK.
2. Create `src/noise.js`: `createNoise(seed)` returning `{ noise2, noise3 }`. Seeded PRNG (mulberry32) to shuffle a
   permutation table; 2D and 3D simplex noise; outputs in [-1, 1]. No Math.random anywhere.
3. Create `index.html`: dark background, `<div id="app">`, an import map `{"imports":{"three":"./vendor/three.module.js"}}`,
   and `<script type="module" src="./src/main.js">`. Create `src/main.js` that only imports `three` and logs nothing yet.
4. Run `./verify.sh 01` until it prints `GATE PASS (01)`.
5. `git add -A && git commit -m "01: blocks, noise, page shell"`.
6. Report: files, gate line.
