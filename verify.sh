#!/usr/bin/env bash
# The gate. Written by the orchestrator; the worker must never edit it or anything under tests/.
# usage: ./verify.sh            all unit + e2e tests
#        ./verify.sh 03         only tests whose file name starts with 03
#        ./verify.sh ..04       every gate up to and including 04 (use this for regression checks)
set -uo pipefail
cd "$(dirname "$0")"
P=${1:-}
fail=0
if [[ "$P" == ..* ]]; then
  max=${P#..}
  pick() { for f in $1; do n=$(basename "$f"); [[ "${n:0:2}" < "$max" || "${n:0:2}" == "$max" ]] && echo "$f"; done; }
  units=$(pick "$(ls tests/unit/*.test.js 2>/dev/null)"); e2es=$(pick "$(ls tests/e2e/*.spec.js 2>/dev/null)")
  [ -n "$units" ] && { node --test $units || fail=1; }
  [ -n "$e2es" ] && { npx playwright test $e2es --reporter=line || fail=1; }
  [ $fail = 0 ] && echo "GATE PASS (..$max)" || echo "GATE FAIL (..$max)"
  exit $fail
fi
units=$(ls tests/unit/${P}*.test.js 2>/dev/null)
[ -n "$units" ] && { node --test $units || fail=1; }
e2es=$(ls tests/e2e/${P}*.spec.js 2>/dev/null)
[ -n "$e2es" ] && { npx playwright test $e2es --reporter=line || fail=1; }
[ $fail = 0 ] && echo "GATE PASS${P:+ ($P)}" || echo "GATE FAIL${P:+ ($P)}"
exit $fail
