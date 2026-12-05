# Build log (append-only; written by the orchestrator)

Roles: Claude (Opus) = orchestrator: wrote SPEC.md, RULES.md, contracts/, tests/, verify.sh, tools/. It writes no
game code. pi 1.8.0 = executor, every line under src/ and index.html, model `local-primary` through the litellm
gateway = the lane `Qwen4-35B-A3B-DF2-BF16-512K` (vLLM, Qwen4-35B-A3B W4A16 + DFlash2 + sm_86 overlays, 2x RTX 3090).
Per contract: tools/run-contract.sh records lane /metrics (evidence/runs/*.csv), pi's full log (*.pi.log) and an
independent gate run (*.gate.log). GPU power/temp/clock for the whole build: evidence/gpu-build.csv.
Every intervention by the orchestrator (follow-up message, test fix, manual action) is logged below with its reason.

## Log
- 2026-12-05 16:40 setup: spec, rules, 8 gates, 8 contracts, telemetry (commit 9521505). Contract 01 started.
- 2026-12-05 16:45 env snapshot: tools/snapshot-env.sh -> evidence/env/ (image digest, vLLM args, overlays, weights
  hashes, GPUs, bench results). GPU logger started.
- 2026-12-05 17:24 contract 01 PASS first try (4,907 tok, 405 tok/s mean). Orchestrator installs Playwright chromium (pi reported the 1.65.2 headless shell missing). Contract 02 started.
- 2026-12-05 17:25 snapshot-env.sh hardened after automated security review: all copies filtered, recursive key drop in pi-model.json, credential scan aborts the snapshot. Earlier snapshot scanned: no credentials.
- 2026-12-05 17:26 contract 02 PASS first try (pi fixed one own failure: tree canopy over a shard). 03+04 started.
- 2026-12-05 17:45 orchestrator fix: RULES told pi to run plain ./verify.sh, which runs not-yet-built e2e gates (75 s timeout each). Added ./verify.sh ..NN, updated RULES and contracts 05-08. Telemetry peak tok/s fixed to per-request (decode_time_sum only grows at request end).
- 2026-12-05 17:45 03, 04 PASS first try. 04 wall time (966 s) is inflated by the plain ./verify.sh bug (pi waited on unbuilt e2e gates). Contract 05 started.
- 2026-12-05 17:50 05 PASS first try. Orchestrator screen check: evidence/screens/05-{noon,dusk,night}.png, 0 page errors, 57 fps (SwiftShader). Noted for polish: islands merge into one landmass; triangle pattern on island undersides. Removed pi's scratch file shot-tmp.mjs (pi's guard blocked deletion). 06-08 started.
- 2026-12-05 18:00 06-08 PASS first try. Orchestrator screen check: evidence/screens/08-*.png, win reachable, 0 errors. Found: islands merge into one landmass; stats panel clipped at 720 px height. Wrote gates 09 (island separation, 3 seeds) and 10 (particles, sfx, glide FOV, panel at 320/768/1440) and contracts 09-10.
- 2026-12-05 18:12 09, 10 PASS first try. Full ./verify.sh: 26 unit + 8 e2e green. Screens evidence/screens/10-hero-*.png. GPU logger stopped. REPORT.md written by the orchestrator (numbers from evidence/stats.json and gpu-build.csv).
- 2026-12-05 18:22 operator asked for a full PWA + mobile. Orchestrator wrote gates 11 (manifest, PNG icons, SW offline boot) and 12 (Pixel 7 emulation: joystick, look drag, jump, mine/place buttons, hotbar tap, layout, portrait hint, desktop no touch UI) and contracts 11-12.
- 2026-12-05 18:31 11 PASS first try. 12: pi's code was right; the gate had an orchestrator bug (devices['Pixel 7'] carries defaultBrowserType, illegal inside describe). pi reported it instead of editing the test, and verified with a stripped copy. Orchestrator fixed the test; gate 12 PASS, full ./verify.sh 26 unit + 14 e2e green. pi also found and fixed a real bug: look delta applied only on the next frame.
- 2026-12-05 18:32 mobile screen check: evidence/screens/12-mobile-*.png, 0 errors. Static server: user unit skyshard-web.service on 127.0.0.1:5181. tailscale serve :10002 needs sudo (operator).
- 2026-12-05 18:52 operator asked for a full playtest. Orchestrator playtest with real inputs and a reachability
  analysis (evidence/playtest/): movement, jump (1.2 blocks), glide (3.0 down / 5.5 forward), mouse mining, respawn,
  150 mine/place cycles (no heap growth, 60 fps) OK. Defects: B1 beacon mineable (game unwinnable), B2 title-background
  click locks the pointer behind the title, mobile SOCKET label overflow, D1 no island reachable from the start by
  gliding (core loop broken). Gates 13 and 14 written; both fail before the fix (checked). Contracts 13-14 started.
- 2026-12-05 19:25 13 PASS, 14 PASS (175k tokens, the hardest contract). Orchestrator bot playthrough (real key and
  mouse events, real physics, no teleport; scratchpad bot -> evidence/playtest/bot.log): run 1 stuck on a tree trunk
  (bot weakness: it now digs through obstacles like a player). Run 2 found game bug G1: updraft columns pass through
  islands (y0 24 .. y1 125), the player hits an island underside. Gate 14 was too weak (distances only): orchestrator
  gap, not a worker fault. Gate 15 written (fails before the fix); contract 15 started.
- 2026-12-05 19:48 15 PASS (69,920 tokens). Full gate: 32 unit + 19 browser tests green.
  Orchestrator bot playthrough (scratchpad script, not part of the repo; key and mouse events, real physics for every
  flight between islands; walking inside one island is a teleport, checked to stay on the same island). Best run (6):
  6 updraft rides and 5 glide landings, 4 of 12 shards mined, one full round trip home, beacon 3/12 socketed at 150 s,
  0 page errors. The run then stopped on a bot routing gap (its model has no path from island 13 to island 18; gate 14
  says there is one). Run 8 landed on an island rim and slid off. Both are bot limits, not proven game bugs; not
  investigated further on the operator's instruction (wrap up; only pi codes and debugs).
  Open for a next round: a full 12-shard bot win, a human playtest on a phone, HTTPS install over the tailnet.
