#!/usr/bin/env bash
# lulakien/qwen4-35b-a3b-2x3090 profiles (sm_86 overlays) on OUR weights and drafter, local conventions:
# GPU1 = rank 0 (env-file, since their EXTRA_ENV splits on commas), vision on (image 32), served name qwen4-35b-a3b.
# usage: PROFILE=general|agent|long1m NAME=qwen4 PORT=8017 MAXLEN=... ./launch/lula.sh [extra vLLM flags]
set -eu
ROOT=$(cd "$(dirname "$0")/.." && pwd)
export NAME=${NAME:-qwen4} PORT=${PORT:-8017} GPUS=0,1 TEXT_ONLY=0 \
  MODEL_DIR=${MODEL_DIR:-$HOME/models/Qwen4-35B-A3B-W4A16-FP8PLE} \
  DRAFT_DIR=${DRAFT_DIR:-$HOME/models/Qwen4-35B-A3B-Dflash2} \
  EXTRA_ENV="--env-file $ROOT/launch/lula.env"
# LANE=1: also publish on the docker bridge, so litellm (host.docker.internal) reaches the lane
[ "${LANE:-0}" = 1 ] && EXTRA_ENV="$EXTRA_ENV -p 172.17.0.1:$PORT:8000 --restart no"
exec "$ROOT/upstream/qwen4-35b-a3b-2x3090/launch/${PROFILE:?general|agent|long1m}.sh" \
  --served-model-name qwen4-35b-a3b --limit-mm-per-prompt "${MM:-{\"image\":32,\"video\":0\}}" "$@"
