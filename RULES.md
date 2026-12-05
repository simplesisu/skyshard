# Rules for the worker (pi)

You implement Skyshard, an original voxel game. The orchestrator writes the specification (`SPEC.md`),
one contract at a time (`contracts/NN-*.md`) and the gate (`verify.sh`, `tests/`).

1. Never create, edit or delete anything in `tests/`, `verify.sh`, `playwright.config.js`, `SPEC.md`,
   `RULES.md`, `contracts/`, `orchestration/`, `evidence/`, `vendor/`, `package.json`.
   If a test looks wrong, say so in your final message; do not work around it.
2. Plain browser ES modules in `src/`. No npm packages besides the vendored `three`. No CDN, no build step.
3. Match the exports in `SPEC.md` exactly: the tests import them by name.
4. Finish a contract by running its gate, e.g. `./verify.sh 03`, and fix your code until it prints
   `GATE PASS`. Also run the earlier gates (`./verify.sh`) so nothing regresses.
5. Commit when the gate passes: `git add -A && git commit -m "NN: <what>"`.
6. End with a short report: files changed, gate result line, anything you could not do.
7. Write real, complete code. No placeholders, no TODO stubs, no "left as an exercise".
