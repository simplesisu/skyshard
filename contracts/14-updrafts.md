# Contract 14: updrafts so the islands are actually connected

Playtest result: with glide ratio 5.5 forward : 3 down, not one island can be reached from the start island by
gliding (most islands are higher than the start, gaps are 8-100 blocks). The core loop does not work.
Read `SPEC.md` "Playtest fixes" (Updrafts), `tests/unit/14-traverse.test.js` (the traversal model) and
`tests/e2e/14-updraft.spec.js`.

Do this, in this order:
1. In `src/world.js`, after islands, spawn, beacon and shards exist, place updrafts deterministically: build the
   island graph with the same model as the test, then greedily add updraft columns in the gaps (between a lower and a
   higher island, near both edges) until every shard island is reachable from the start island and back. Give each
   updraft `y0` a little below the lower island's surface and `y1` a few blocks above the higher island's surface.
   Keep the count reasonable (aim for 8-30). Export `updrafts` and `updraftAt`.
2. Gameplay: in the main loop, when airborne and gliding (or holding jump while falling) inside `updraftAt(...) > 0`,
   set vy = +8 and cap the height at y1 + 3. Play a soft whoosh once on entering.
3. Visual (`src/render.js` or a new `src/updrafts.js`): a tall translucent swirling column of rising particles per
   updraft, cyan-white, visible at distance; count them in `__game.updraftVisuals`. Keep it cheap (instancing).
4. Keep all earlier gates green, especially 02 and 09. Bump the service worker VERSION and precache new files.
5. `./verify.sh 14` until `GATE PASS (14)`; `./verify.sh ..14` green. Commit `14: updrafts`. Report the number of
   updrafts per test seed.
