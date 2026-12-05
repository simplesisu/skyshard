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
