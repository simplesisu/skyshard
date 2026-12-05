# Contract 06: movement, mining, placing, shards, beacon

Read `SPEC.md` (controls, test hook, the paragraph after DOM ids) and `tests/e2e/06-play.spec.js`.

Do this, in this order:
1. Input: WASD relative to camera yaw (walk speed 5.5 blocks/s, a bit of air control), Space jump (vy = 9) when
   onGround, holding Space while falling sets `gliding`. Keys work without pointer lock. Click on the canvas
   requests pointer lock; mouse movement turns yaw/pitch (pitch clamped to +-89 deg) only while locked.
2. Physics each frame via `step(player, dt, isSolidAt)`. Below y = 0: teleport to spawn.
3. `mine()`: raycast from the eye along the view, reach 6. If hit: set the cell to AIR, add to `inventory`
   (SHARD increments `shardsCollected` instead), return the hit. Left mouse button calls it.
4. `place()`: raycast; target cell = hit + normal; refuse (return null) if no hit, target not AIR, target overlaps
   the player AABB, or inventory[selected] < 1. Otherwise set block, decrement inventory, return `{x,y,z}`.
   Right mouse button calls it (prevent the context menu).
5. `socket()` (key E): if within 4 blocks of `world.beacon`, move all carried shards into `shardsSocketed`;
   when it reaches 12 set `won = true`.
6. Highlight the targeted block with a thin wireframe box.
7. Keep `#hud-beacon` text `Beacon: n / 12` and `#hud-shards` `Shards: n / 12` up to date
   (create them now if contract 05 did not).
8. `./verify.sh 06` until `GATE PASS (06)`; whole `./verify.sh` green. Commit `06: play`. Report.
