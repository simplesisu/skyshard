# Contract 04: voxel raycast and player physics

Read `SPEC.md` sections `src/raycast.js`, `src/physics.js` and `tests/unit/04-raycast-physics.test.js`.

Do this, in this order:
1. `src/raycast.js`: `raycast(origin, dir, maxDist, isSolidAt)` with Amanatides-Woo traversal. Normalise dir.
   Return the first solid cell, the normal of the face you entered through and the distance along the ray to that
   face. Origin inside a solid cell -> that cell, normal 0,0,0, dist 0. Return null past maxDist.
2. `src/physics.js`: `GRAVITY`, `PLAYER`, `step(body, dt, isSolidAt)`. Clamp dt to 0.05. Gravity on vy; if
   `gliding` and vy < -3 set vy = -3. Move X, then Y, then Z; after each axis test the AABB (w x h x w, x/z centre,
   y feet) against solid cells, snap to the contact face (epsilon 1e-4), zero that velocity component. Landing sets
   onGround true; any upward move or airborne frame sets it false.
3. `./verify.sh 04` until `GATE PASS (04)`; earlier gates still pass. Commit `04: raycast and physics`. Report.
