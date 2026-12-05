#!/usr/bin/env bash
# Reproducibility snapshot for the Reddit write-up (orchestrator tool). Paths under $HOME are written as ~.
set -u
cd "$(dirname "$0")/.."
E=evidence/env; mkdir -p $E
red() { sed "s|$HOME|~|g" | grep -viE 'token|secret|api_key|password|bearer'; }
L=qwen4-df2-bf16-512k
docker inspect $L --format '{{.Config.Image}}' | red > $E/image.txt
docker image inspect "$(cat $E/image.txt)" --format '{{index .RepoDigests 0}}' >> $E/image.txt 2>/dev/null
docker inspect $L --format '{{json .Args}}' | python3 -m json.tool | red > $E/vllm-args.json
docker inspect $L --format '{{range .Config.Env}}{{println .}}{{end}}' | grep -E '^(QWEN4|VLLM|HOSTAR|NCCL|CUDA)' | red > $E/container-env.txt
docker inspect $L --format '{{range .Mounts}}{{println .Source "->" .Destination}}{{end}}' | red > $E/overlay-mounts.txt
cat ~/ai/projects/qwen4/logs/$L.last_cmd.txt 2>/dev/null | red > $E/docker-run.txt
cp ~/ai/projects/qwen4/upstream/qwen4-35b-a3b-2x3090/logs/$L.last_cmd.txt $E/docker-run.txt 2>/dev/null && sed -i "s|$HOME|~|g" $E/docker-run.txt
( cd ~/ai/projects/qwen4/upstream/qwen4-35b-a3b-2x3090 && echo "lulakien/qwen4-35b-a3b-2x3090 $(git rev-parse HEAD) $(git log -1 --format=%cd)" ) > $E/upstream.txt
for d in ~/models/Qwen4-35B-A3B-W4A16-FP8PLE ~/models/Qwen4-35B-A3B-Dflash2; do
  echo "== $(basename $d)  $(du -sh -L $d | cut -f1)"; ( cd -P $d && sha256sum config.json *.index.json 2>/dev/null; git -C . log -1 --format='hf commit %H' 2>/dev/null; cat .cache/huggingface/download/*.metadata 2>/dev/null | head -2 )
done > $E/weights.txt
python3 -c "import json;print(json.dumps(json.load(open('$HOME/models/Qwen4-35B-A3B-W4A16-FP8PLE/config.json')).get('quantization_config'),indent=1))" > $E/quantization_config.json
nvidia-smi --query-gpu=index,name,pci.bus_id,driver_version,vbios_version,power.limit,power.max_limit,clocks.max.sm,memory.total,pcie.link.gen.max,pcie.link.width.max --format=csv > $E/gpus.csv
nvidia-smi topo -m > $E/gpu-topology.txt 2>&1
{ uname -srm; lsb_release -ds 2>/dev/null; lscpu | grep -E 'Model name|^CPU\(s\)'; free -g | head -2; docker --version; nvidia-container-cli --version 2>/dev/null | head -1; node --version; echo "pi $(pi --version 2>&1 | head -1)"; npx playwright --version; } > $E/system.txt
cp ~/ai/projects/qwen4/results/SUMMARY.txt $E/bench-summary.txt
for a in L-agent-20261205-1530 b-512-bf16-20261204-1552; do mkdir -p $E/bench/$a; cp ~/ai/projects/qwen4/results/$a/{ab,think,quality,needle-*}.json $E/bench/$a/ 2>/dev/null; done
cp ~/ai/projects/qwen4/upstream/bench/{ab_spec.py,needle.py,bench_qwen4.py} ~/ai/projects/qwen4/bench/think.py $E/bench/ 2>/dev/null
cp ~/ai/projects/qwen4/launch/lula.sh ~/ai/projects/qwen4/launch/lula.env ~/ai/projects/qwen4/lane.sh $E/
python3 - <<'PY' > evidence/env/pi-model.json
import json,os
m=json.load(open(os.path.expanduser('~/.pi/agent/models.json')))
p=m.get('providers',m).get('litellm-gateway',{})
p={k:v for k,v in p.items() if 'key' not in k.lower()}
print(json.dumps(p,indent=1)[:4000])
PY
echo "snapshot $(date -Is)" > $E/SNAPSHOT_TIME
ls $E
