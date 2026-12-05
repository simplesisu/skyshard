# Skyshard: a voxel game written by a local 35B model on two RTX 3090s

Every line of game code (`src/`, `index.html`, `sw.js`, manifest, icon generator) was written by **pi** (a coding agent)
running on **Qwen4-35B-A3B**, served locally by vLLM on 2x RTX 3090. A frontier model (Claude) acted only as the
orchestrator. It wrote the spec, 15 contracts and the test gates, and checked the result on screen. It wrote no game code.

Screenshots: `evidence/screens/10-hero-noon.png`, `10-hero-dusk.png`, `08-stats.png`, `08-win.png`.

## The game
You stand on a floating island above a cloud sea. Twelve glowing sky shards lie scattered across separate islands.
Mine them, glide or bridge between islands, and socket them into the beacon on your start island. Features: seeded
procedural islands, greedy meshing with ambient occlusion, voxel raycasting, AABB physics with gliding, a day/night
cycle with a shader sky and an animated cloud sea, mining particles, synthesized WebAudio sound, a HUD with a compass
and hotbar, a win screen, an installable offline PWA, and touch controls for phones (virtual joystick, drag to look, action buttons). Press `B` in game to see the build telemetry. It is plain ES modules and three.js with
no build step, and it runs at 60 fps even in software WebGL.

## Build numbers (measured on the serving lane's /metrics, not estimated)

| | |
|---|---|
| Contracts | 15. Every contract passed its gate. Contract 12 first failed only because of a bug in the orchestrator's test, which pi reported instead of editing the test. 13-15 came from an orchestrator playtest |
| Tokens generated | **638,836** |
| Prompt tokens processed | 41.0 M (agent context re-sent each turn; mostly prefix-cache hits) |
| Mean decode speed during the build | **247.5 tok/s** (real agent traffic: tool calls, reasoning, code) |
| Peak single-request decode | **1,335 tok/s** (DFlash2 speculative decoding on repetitive code) |
| Wall time | 86 min total. 16 min of that is contract 04, where pi waited on not-yet-built browser tests because of an orchestrator rule bug (see build log) |
| Tests | 32 unit + 19 browser (Playwright) tests incl. Pixel 7 touch emulation and offline boot, all green |
| GPU power while busy | GPU0 197 W avg (cap 200), GPU1 301 W avg (cap 320); max temp 77 °C |

| # | contract | tokens | decode tok/s | peak tok/s | spec. acceptance length | wall s |
|---|---|---|---|---|---|---|
| 01 | blocks, noise, page shell | 4,907 | 404.7 | 922.9 | 4.25 | 30 |
| 02 | world generation | 20,177 | 251.6 | 277.6 | 2.67 | 92 |
| 03 | greedy mesher + AO | 37,283 | 271.2 | 792.1 | 3.10 | 153 |
| 04 | raycast + physics | 13,101 | 280.3 | 450.0 | 3.17 | 966* |
| 05 | renderer, sky, loop | 48,207 | 263.2 | 657.0 | 2.87 | 247 |
| 06 | movement, mining, beacon | 10,902 | 231.7 | 304.3 | 2.49 | 163 |
| 07 | HUD, compass, win | 33,785 | 266.8 | 555.4 | 2.88 | 331 |
| 08 | build stats panel | 9,643 | 275.2 | 562.0 | 2.90 | 58 |
| 09 | separate floating islands | 51,475 | 241.7 | 488.3 | 2.69 | 252 |
| 10 | particles, sound, glide feel | 61,831 | 237.6 | 632.8 | 2.81 | 347 |
| 11 | installable offline PWA | 30,320 | 284.1 | 899.2 | 3.06 | 149 |
| 12 | touch controls, mobile layout | 56,877 | 225.9 | 505.6 | 2.61 | 329 |
| 13 | playtest bug fixes | 15,176 | 237.5 | 453.7 | 2.52 | 726 |
| 14 | updrafts (connect the islands) | 175,232 | 240.4 | 1335.0 | 2.79 | 947 |
| 15 | updraft columns open sky | 69,920 | 242.4 | 470.7 | 2.71 | 371 |

Decode tok/s = Δ`vllm:generation_tokens_total` / Δ`vllm:request_decode_time_seconds_sum` over the contract.
Peak = the same ratio for a single request (pi sends one request at a time). Raw 2 s samples: `evidence/runs/*.csv`.

## Hardware and serving recipe

- 2x RTX 3090 24 GB, PCIe, no NVLink, tensor parallel 2. Power caps 200 W (GPU0) and 320 W (GPU1). Host 122 GB RAM.
- Model: Qwen4-35B-A3B (MoE, 3B active), Tech2wild **W4A16-FP8PLE** checkpoint. INT4 group-32 routed experts,
  BF16 dense, FP8 n-gram table in host RAM. The `w8dense` overlay quantizes the dense projections to int8 per-channel at load.
- Engine: vLLM image `vllm/vllm-openai@sha256:63a160da…d286`, BF16 KV cache, 512K context, max 8 seqs,
  KV offload 32 GB, vision on (32 images per prompt).
- Speculative decoding: RadixArk **DFlash2** drafter, k=7.
- Kernels: the sm_86 file overlays from [lulakien/qwen4-35b-a3b-2x3090](https://github.com/lulakien/qwen4-35b-a3b-2x3090)
  at commit `40e5cb2`: skinny86, hostar_ce, hostll, dflash2, draftw8, qsa86, w8dense, pov, gdn86, hcfuse, moefast.
  No P2P needed (host-memory/copy-engine all-reduce). We did **not** use their optional `gpu-unlock` firmware module.
- Exact docker command, vLLM args, container env, overlay mounts, weight hashes: `evidence/env/`.

### Lane benchmark (same hardware, before the build; 512-token generations, sampled)

| tok/s | stock vLLM + DFlash2 | + sm_86 overlays (this lane) |
|---|---|---|
| prose, 1 stream | 149 | 214 |
| code, 1 stream | 319 | **464** |
| code, 4 streams | 732 | 802 |
| thinking, math | 354 | **485** |
| needle at 480K | 3/3 | 3/3 |

## Method (reproducible)
1. The orchestrator writes `SPEC.md` (exact module exports and DOM ids), `RULES.md`, and per contract a failing gate
   (`tests/`, `verify.sh`) **before** the worker starts. The worker may not touch tests, the gate or the spec.
2. `tools/run-contract.sh NN` runs `pi -p` against the gateway role `local-primary`, records lane metrics, then runs
   the gate independently. The full pi transcript for every contract is in `evidence/runs/NN-*.pi.log`.
3. The orchestrator checks the running game in headless Chromium (screenshots in `evidence/screens/`) and writes
   follow-up contracts for defects the gates did not catch. Contracts 09-10 came from that review, 11-12 from the operator asking for PWA + mobile: the islands
   merged into one landmass, and the stats panel was clipped.
4. Every orchestrator intervention is logged with its reason in `orchestration/BUILDLOG.md`.

Reproduce: start the lane with `evidence/env/docker-run.txt`, point pi at it, then run `tools/run-contract.sh 01` … `10`.
Play: `python3 -m http.server` in this folder, open `index.html`.

## Honest caveats
- An LLM run is not deterministic. Re-running the contracts gives different code and different token counts.
- The orchestrator is a frontier model. Its contracts are detailed (algorithms named, numbers given), so this shows a
  local model executing well-specified engineering work, not designing a game from one prompt.
- The tests check behaviour, not fun. No human has played it yet. The orchestrator playtested with scripts: it found
  4 defects that every gate had passed (beacon mineable, title click trapped the pointer, no island reachable by
  gliding, updraft columns blocked by islands) and pi fixed them (contracts 13-15). A physics bot then rode 6 updrafts,
  mined 4 shards and socketed 3 at the beacon. It did not finish all 12; the stops were bot routing limits.
- The `w8dense` int8 dense weights are a small numerics change. Upstream reports unchanged NLL; we did not re-measure.
- Mean tok/s covers all lane traffic during each contract. Nothing else used the lane during the build, but that
  was not enforced.
