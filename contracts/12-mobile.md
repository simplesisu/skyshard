# Contract 12: phones and tablets

Read `SPEC.md` "PWA and mobile" and `tests/e2e/12-mobile.spec.js` (it emulates a Pixel 7 and sends touch
Pointer Events to your elements).

Do this, in this order:
1. `src/touch.js`: build `#touch-controls` (only in touch mode). `#joystick` bottom-left: a base ring + knob, output
   a vector (-1..1) fed into the same movement code as WASD. `#look-zone` covers the right half behind the buttons:
   drag delta turns yaw/pitch (sensitivity ~0.005 rad/px). Buttons bottom-right in a thumb arc: `#btn-jump`
   (press = jump, hold while airborne = glide), `#btn-mine`, `#btn-place`, `#btn-socket` (enabled look when near the
   beacon). Use `env(safe-area-inset-*)`, `touch-action: none`, prevent default on pointer events, track pointers by
   pointerId so move + look + button work at the same time.
2. Expose `__game.touch`, `__game.yaw`, `__game.pitch`. In touch mode `#btn-play` just hides the title (no pointer lock),
   and the hotbar slots select on tap.
3. Responsive HUD: on short screens (height < 500) shrink hotbar/HUD so nothing overlaps the controls; nothing may
   leave the viewport; the page never scrolls.
4. `#rotate-hint`: fullscreen-ish overlay "Rotate your phone" shown only for touch + portrait (CSS media query).
5. Performance on touch devices: pixel ratio min(devicePixelRatio, 1.5), shorter fog distance, fewer particles.
6. `./verify.sh 12` until `GATE PASS (12)`; `./verify.sh ..12` green. Commit `12: mobile`. Report.
