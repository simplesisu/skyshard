#!/usr/bin/env bash
# The gate. Written by the orchestrator; the worker must never edit it or anything under tests/.
# usage: ./verify.sh            all unit + e2e tests
#        ./verify.sh 03         only tests whose file name starts with 03
set -uo pipefail
cd "$(dirname "$0")"
P=${1:-}
fail=0
units=$(ls tests/unit/${P}*.test.js 2>/dev/null)
[ -n "$units" ] && { node --test $units || fail=1; }
e2es=$(ls tests/e2e/${P}*.spec.js 2>/dev/null)
[ -n "$e2es" ] && { npx playwright test $e2es --reporter=line || fail=1; }
[ $fail = 0 ] && echo "GATE PASS${P:+ ($P)}" || echo "GATE FAIL${P:+ ($P)}"
exit $fail
