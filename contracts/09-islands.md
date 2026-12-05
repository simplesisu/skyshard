# Contract 09: real floating islands

The islands currently merge into one landmass, so gliding is pointless. Read `SPEC.md` "Polish additions" and
`tests/unit/09-islands.test.js`.

Do this, in this order:
1. In `src/world.js`, change only the island mask so land breaks into separate islands: e.g. a cellular
   (Worley/Voronoi) pattern seeded from `createNoise`, one island per cell with a random radius 0.35-0.75 of the cell,
   edges roughened with noise2, plus the guaranteed start island at the centre (radius about 14-18).
   Vary each island's top height (y 50-100) so the world has layers to glide down between.
2. Keep the carrot underside, layers, trees, spawn/beacon/shard rules. The 02 gate must still pass.
3. Island undersides show a noisy triangle pattern from above. Smooth the underside taper (lower-frequency 3D
   noise) so it reads as rock, not speckle.
4. `./verify.sh 09` until `GATE PASS (09)`; then `./verify.sh ..09` (it also re-runs the browser gates, keep them
   green). Commit `09: separate floating islands`. Report the island counts per seed from the test output.
