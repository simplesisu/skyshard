#!/usr/bin/env python3
"""Thinking-on decode speed + acceptance length (upstream benches all run thinking off).

usage: think.py ROOT_URL MODEL OUT.json      ROOT_URL has no /v1, e.g. http://127.0.0.1:8017
Each prompt: reasoning_effort "high", Qwen thinking sampling (T=1.0, top_p 0.95, top_k 20), max 4096 tokens,
random run id first so the prefix cache never helps. tok/s = (completion_tokens-1) / (last chunk - first chunk), reasoning included.
AL = 1 + accepted/drafts from /metrics deltas around each request.
"""
import json, re, sys, time, urllib.request, uuid

ROOT, MODEL, OUT = sys.argv[1].rstrip("/"), sys.argv[2], sys.argv[3]
PROMPTS = {
    "math": "A tank fills in 6 h with pipe A and 9 h with pipe B; a drain empties it in 12 h. All open, how long to fill? Show reasoning.",
    "code": "Write a Python function that returns the longest palindromic substring in O(n^2), with tests.",
    "prose": "Explain to a new sysadmin why RAID is not a backup, with a short real-world style example.",
}


def metrics():
    txt = urllib.request.urlopen(ROOT + "/metrics", timeout=10).read().decode()
    get = lambda n: sum(float(v) for v in re.findall(rf"^{n}(?:{{[^}}]*}})? ([0-9.e+]+)$", txt, re.M))
    return get("vllm:spec_decode_num_accepted_tokens_total"), get("vllm:spec_decode_num_drafts_total")


def run(prompt):
    body = {"model": MODEL, "stream": True, "max_tokens": 4096, "reasoning_effort": "high", "stream_options": {"include_usage": True},
            "temperature": 1.0, "top_p": 0.95, "top_k": 20,
            "messages": [{"role": "user", "content": f"[run {uuid.uuid4().hex[:8]}] {prompt}"}]}
    req = urllib.request.Request(ROOT + "/v1/chat/completions", json.dumps(body).encode(),
                                 {"Content-Type": "application/json"})
    a0, d0 = metrics()
    t0, times, text, usage = time.time(), [], "", {}
    with urllib.request.urlopen(req, timeout=900) as r:
        for line in r:
            if not line.startswith(b"data: ") or line.strip() == b"data: [DONE]":
                continue
            ev = json.loads(line[6:])
            if ev.get("usage"):
                usage = ev["usage"]
            if not ev.get("choices"):
                continue
            delta = ev["choices"][0]["delta"]
            piece = (delta.get("reasoning_content") or delta.get("reasoning") or "") + (delta.get("content") or "")
            if piece:
                times.append(time.time()); text += piece
    a1, d1 = metrics()
    n = len(times)
    dur = times[-1] - times[0] if n > 1 else float("nan")
    toks = usage.get("completion_tokens", 0) - 1
    return {"ttft_s": round(times[0] - t0, 3) if times else None, "chunks": n, "chars": len(text), "completion_tokens": usage.get("completion_tokens"),
            "decode_s": round(dur, 2), "AL": round(1 + (a1 - a0) / (d1 - d0), 3) if d1 > d0 else None,
            "tok_s": round(toks / dur, 1) if n > 1 else None, "tail": text[-200:]}


res = {name: run(p) for name, p in PROMPTS.items()}
json.dump(res, open(OUT, "w"), indent=1, ensure_ascii=False)
for k, v in res.items():
    print(f"{k:8} AL={v['AL']} {v['tok_s']} tok/s  ttft={v['ttft_s']}s  chars={v['chars']}")
