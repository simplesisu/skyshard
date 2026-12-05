#!/usr/bin/env bash
# usage: tools/run-contract.sh NN [follow-up message file]   (orchestrator tool)
# Runs pi on contracts/NN-*.md (or a follow-up), measures the lane, then runs the gate independently.
set -u
cd "$(dirname "$0")/.."
N=$1; C=$(ls contracts/$N-*.md | head -1); NAME=$(basename "$C" .md | cut -d- -f2-)
MSG=${2:-$C}; TS=$(date +%Y%m%d-%H%M%S); mkdir -p evidence/runs
CSV=evidence/runs/$N-$TS.csv
python3 tools/telemetry.py sample "$CSV" & TEL=$!
t0=$(date +%s)
pi -p --provider litellm-gateway --model local-primary --approve --session-id "skyshard-$N" \
   --append-system-prompt "$(cat RULES.md)" "$(cat "$MSG")" < /dev/null > "evidence/runs/$N-$TS.pi.log" 2>&1
rc=$?; sleep 2; kill $TEL; wall=$(( $(date +%s) - t0 ))
python3 tools/telemetry.py record "$N" "$NAME" "$CSV" "$wall"
./verify.sh "$N" > "evidence/runs/$N-$TS.gate.log" 2>&1; g=$?
echo "contract $N pi_rc=$rc wall=${wall}s gate=$( [ $g = 0 ] && echo PASS || echo FAIL ) log=evidence/runs/$N-$TS.pi.log"
tail -3 "evidence/runs/$N-$TS.gate.log"
