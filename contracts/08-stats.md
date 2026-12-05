# Contract 08: "How this was built" panel

Read `SPEC.md` (Build stats panel, DOM ids) and `tests/e2e/08-stats.spec.js`. `evidence/stats.json` is written by
the orchestrator; read its fields, never write it.

Do this, in this order:
1. `src/stats.js`: fetch `./evidence/stats.json` (no cache) and render `#stats`: a modal panel with headline
   "Built by a local model", the model, quant, engine, hardware, power, agent fields, big numbers for total tokens
   (`toLocaleString('en-US')`), mean tok/s and peak tok/s, wall time in minutes, and `<table id="stats-table">`
   with one tbody row per contract: id, name, tokens, decode tok/s, peak tok/s, minutes.
   Draw a small inline SVG bar chart of tok/s per contract above the table.
2. Open with `#btn-stats` or key B; close with Escape or a close button. Must not crash if the file is missing
   (then show "No build stats yet").
3. `./verify.sh 08` until `GATE PASS (08)`; whole `./verify.sh` green. Commit `08: build stats panel`. Report.
