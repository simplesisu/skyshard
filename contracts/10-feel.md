# Contract 10: game feel and responsive panel

Read `SPEC.md` "Polish additions" and `tests/e2e/10-feel.spec.js`.

Do this, in this order:
1. `src/fx.js`: mining particle bursts (8-14 small cubes in the block colour, gravity, fade, expire < 1.5 s) using
   one `InstancedMesh`; expose the live count as `__game.particles`.
2. `src/sfx.js`: WebAudio synthesized sounds (create the AudioContext on the first user gesture, e.g. Play):
   mine (noise burst + low thump), place (short click), shard pickup (bright arpeggio), socket (rising chord),
   jump (soft blip), wind while gliding (filtered noise, volume by speed). Count every played effect in `__game.sfx`.
   If no AudioContext exists yet, still count the effect (so headless tests can see it).
3. Glide feel: expose `__game.camera`; FOV eases from 75 to 88 while gliding, back when not; slight camera roll from
   strafe; draw two thin translucent wing quads at the screen edges while gliding.
4. Block highlight pulses softly; the crosshair turns cyan when aiming at a shard.
5. `#stats` panel: `max-height: calc(100vh - 32px)`, `overflow-y: auto`, width `min(900px, 100vw - 24px)`, the table
   scrolls horizontally inside a wrapper on narrow screens; nothing on the page may scroll sideways at 320 px.
6. `./verify.sh 10` until `GATE PASS (10)`; `./verify.sh ..10` green. Commit `10: game feel`. Report.
