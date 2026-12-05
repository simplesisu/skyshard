# Contract 05: renderer, sky and the game loop

Read `SPEC.md` sections `src/main.js`, `DOM ids` and the paragraph after it, then `tests/e2e/05-render.spec.js`.
This is the first browser contract. Run the gate with `./verify.sh 05` (Playwright, software WebGL; slow is fine).

Do this, in this order:
1. Split the browser code: `src/main.js` (boot + loop + `window.__game`), `src/render.js` (scene, chunk meshes,
   sky, lights, clouds, day/night), `src/hud.js` (DOM HUD), `src/input.js` (keyboard/mouse). Keep files < 400 lines.
2. Boot: create `World(20261205)`, mesh every chunk with `meshChunk` into one `THREE.Mesh` per non-empty chunk
   (BufferGeometry with position/normal/color, `MeshLambertMaterial({ vertexColors: true })`). Set
   `__game.chunkMeshes` to the count. Then set `ready = true`.
3. Each frame: rebuild meshes of `world.dirtyChunks()`, then `clearDirty()`.
4. Sky: a large inverted sphere with a vertical gradient shader whose colours follow the time of day
   (deep blue night with stars, orange dawn/dusk, light blue noon). Sun and moon directional light that rotate with
   time; hemisphere light; fog matching the horizon colour. One day = 240 s. `setTime(t)` jumps to t (0..1, 0.5 noon).
5. Cloud sea: a big plane at y = 14 with a soft animated noise shader, semi-transparent white.
6. Shards and beacon glow: add a small pulsing PointLight-free trick: an additive sprite or emissive cube overlay at
   each SHARD position and at the beacon (keep the light count small).
7. Camera: perspective 75 deg, at player feet + 1.6; `lookAt(x,y,z)` sets yaw/pitch so the view aims there;
   `teleport` sets the body position and zeroes velocity. Player body from `physics.js`, starts at `world.spawn`.
8. FPS: smoothed value in `__game.fps` and in `#fps`.
9. Minimal DOM: `#title` (game name "SKYSHARD", tagline, `#btn-play`, `#btn-stats`), `#hud` with `#crosshair`,
   `#fps`. Other HUD parts come in contract 07; add empty placeholders now if convenient.
10. `./verify.sh 05` until `GATE PASS (05)`; `./verify.sh` (all) must not regress earlier gates. Commit
    `05: renderer and loop`. Report.
