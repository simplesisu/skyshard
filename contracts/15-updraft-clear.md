# Contract 15: updrafts must be flyable

Playtest (a bot playing with real keys and physics): it glided into the updraft at x -9.5, z -38.5
(y0 24 .. y1 125, r 4) from the start island, rose, and hit the underside of the island above it (ground at y 86
straight over the column axis). It could not get past. Gate 14's traversal model only measured distances, so it
did not see this. Also, most updraft columns span nearly the whole world height, which is not a design: each column
should bridge one gap.

Read `SPEC.md` (the last bullet of "Playtest fixes") and `tests/unit/15-updraft-clear.test.js`.

Do this, in this order:
1. When placing an updraft, choose an axis position whose whole column (radius r, y0 .. y1 + 3) is open sky:
   test candidate positions in the gap between the two islands it connects and reject any that hit terrain
   (islands, undersides, trees). Prefer positions next to the lower island's edge so the player can glide in.
2. Size each column to its gap: y0 a few blocks below the lower island's surface, y1 a few blocks above the higher
   island's surface, y1 - y0 <= 64.
3. Keep gate 14 (every shard island reachable and returnable) green: if a pair cannot be connected with one clear
   column, chain two columns via an intermediate island.
4. `./verify.sh 15` until `GATE PASS (15)`; `./verify.sh ..15` green. Bump the service worker VERSION.
   Commit `15: flyable updrafts`. Report updrafts per seed and the tallest column.
