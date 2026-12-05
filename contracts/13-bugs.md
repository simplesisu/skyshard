# Contract 13: playtest bug fixes

A playtest found these defects. Read `SPEC.md` "Playtest fixes" and `tests/e2e/13-bugs.spec.js`.

1. B1: the beacon can be mined, which makes the game unwinnable. `mine()` must refuse the BEACON block.
2. B2: on the title screen, a click outside the buttons reaches the canvas (title has pointer-events: none), locks the
   pointer and can mine, while the title stays visible. The player is then stuck behind the title. Only act on canvas
   clicks while no overlay (`#title`, `#stats`, `#win`) is open; keep the buttons working.
3. Ignore pointer-lock mouse deltas above 250 px in one event (the Chrome spike when the lock engages).
4. On phones the SOCKET label overflows its round button. Make every touch label fit (smaller font or icon + label).

Do this, in this order: fix 1-4; `./verify.sh 13` until `GATE PASS (13)`; `./verify.sh ..13` green;
commit `13: playtest fixes`; report.
