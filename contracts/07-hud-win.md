# Contract 07: HUD, hotbar, compass, title and win screen

Read `SPEC.md` (DOM ids) and `tests/e2e/07-hud-win.spec.js`.

Do this, in this order:
1. Hotbar `#hotbar`: exactly 5 `.slot` elements for DIRT, STONE, PLANK, SAND, LEAF; each shows the block colour
   swatch, key number and inventory count; the selected one has class `selected`. Keys Digit1..Digit5 and the
   mouse wheel select. `__game.selected` holds the block id. Give the player 16 PLANK at start.
2. `#compass`: an arrow (CSS rotation) pointing toward the nearest shard that is still in the world, relative to the
   camera yaw, with the distance in blocks; hidden when none are left (then point at the beacon instead).
3. Title screen `#title`: overlay with the name, a one-line story, controls help, `#btn-play` (hides the title,
   requests pointer lock) and `#btn-stats`. Esc returns to the title when not locked.
4. Win screen `#win`: hidden until `won`; "The beacon is lit" headline, time taken, blocks mined/placed, a button to
   keep exploring. When won, the beacon shoots a tall light beam (additive cylinder) into the sky.
5. Style: clean, readable, semi-transparent dark panels, a single accent colour (shard cyan). No external fonts.
6. `./verify.sh 07` until `GATE PASS (07)`; whole `./verify.sh` green. Commit `07: HUD and win`. Report.
