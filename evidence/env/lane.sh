#!/usr/bin/env bash
# Start one of the two published Qwen4 lanes (called by c3-lane --qwen4 <variant>).
#   bf16-512k  Qwen4-35B-A3B-DF2-BF16-512K  container qwen4-df2-bf16-512k :8201  (bench arm L-agent since 2026-12-05:
#              lulakien sm_86 overlays + DFlash2 k=7 via launch/lula.sh; was b-512-bf16)
#   fp8-1m     Qwen4-35B-A3B-DF2-FP8-1M     container qwen4-df2-fp8-1m    :8202  (bench arm L-1m-agent since 2026-12-05:
#              long1m profile + DFlash2 k=7, FP8 KV, 2 seqs; was b-1m-andy)
set -eu
cd "$(dirname "$0")"
export LANE=1 MODE=dflash2 MM='{"image":32,"video":0}'
case "${1:?bf16-512k|fp8-1m}" in
  bf16-512k) NAME=qwen4-df2-bf16-512k PORT=8201 MAXLEN=524288 PROFILE=agent exec ./launch/lula.sh --kv-offloading-size 32 ;;
  fp8-1m)    NAME=qwen4-df2-fp8-1m PORT=8202 PROFILE=long1m SPEC=dflash2 \
             OVERLAYS=skinny86,hostar_ce,hostll,dflash2,draftw8,qsa86,w8dense,pov,gdn86,hcfuse,moefast \
             exec ./launch/lula.sh --kv-offloading-size 32 ;;
  *) echo "variant must be bf16-512k or fp8-1m"; exit 1 ;;
esac
