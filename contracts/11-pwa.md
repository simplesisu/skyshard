# Contract 11: installable, offline PWA

Read `SPEC.md` "PWA and mobile" and `tests/e2e/11-pwa.spec.js`.

Do this, in this order:
1. `tools/make-icons.mjs` (Node, only `node:zlib` and `node:fs`): render the Skyshard icon into RGBA pixel buffers
   (dark-blue sky gradient, a cyan diamond shard over a small green-brown floating island) and write valid PNGs:
   `icons/icon-192.png`, `icons/icon-512.png`, `icons/icon-maskable-512.png` (content inside the inner 80 % safe zone),
   `icons/apple-touch-icon-180.png`. Run it and commit the PNGs.
2. `manifest.webmanifest` with every field SPEC lists; relative `start_url` "./" and `scope` "./" so it works
   from any sub-path.
3. `index.html`: link the manifest, theme-color meta, apple-touch-icon, apple-mobile-web-app-capable meta,
   viewport `width=device-width, initial-scale=1, viewport-fit=cover, user-scalable=no`.
4. `sw.js` at the project root as SPEC describes. Bump a `VERSION` constant to invalidate. Register it from
   `src/main.js` after load (skip silently when `navigator.serviceWorker` is missing).
5. `./verify.sh 11` until `GATE PASS (11)`; `./verify.sh ..11` green. Commit `11: PWA`. Report.
