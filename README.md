# Skyshard

A three.js voxel game (installable PWA, touch controls) written entirely by a local Qwen4-35B-A3B on 2x RTX 3090 through the pi coding agent, with a frontier model as orchestrator only.

- Write-up, build numbers, serving recipe: [REPORT.md](REPORT.md)
- Play: `python3 -m http.server` in this folder, open http://localhost:8000
- Controls: WASD, mouse look (click to lock), Space jump / hold to glide (ride the updraft columns), left click mine, right click place, 1-5 hotbar, E socket shards at the beacon, B build stats. Touch controls on phones.
- Evidence: `evidence/` (lane config, per-contract pi transcripts, metrics), `orchestration/BUILDLOG.md`

License: public domain ([Unlicense](LICENSE)), except the vendored three.js (MIT).

Paths in the published logs were redacted: the home directory is shown as `~`, the host name as `local`.
