#!/usr/bin/env python3
"""Lane telemetry for one contract run (orchestrator tool, stdlib only).
  telemetry.py sample OUT.csv          poll the lane /metrics every 2 s until killed
  telemetry.py record ID NAME CSV WALL append one contract to evidence/contracts.jsonl and rebuild evidence/stats.json
decode tok/s per window = d(generation_tokens_total) / d(request_decode_time_seconds_sum) (all requests on the lane)."""
import json, os, re, sys, time, urllib.request
URL = os.environ.get("LANE_METRICS", "http://127.0.0.1:8201/metrics")
KEYS = {"gen": "vllm:generation_tokens_total", "prompt": "vllm:prompt_tokens_total",
        "dec": "vllm:request_decode_time_seconds_sum", "acc": "vllm:spec_decode_num_accepted_tokens_total",
        "drafts": "vllm:spec_decode_num_drafts_total"}
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
EV = os.path.join(HERE, "evidence")

def scrape():
    txt = urllib.request.urlopen(URL, timeout=5).read().decode()
    out = {}
    for k, name in KEYS.items():
        out[k] = sum(float(m) for m in re.findall(r"^" + re.escape(name) + r"\{[^}]*\} ([0-9.e+-]+)$", txt, re.M))
    return out

def sample(path):
    with open(path, "a") as f:
        if f.tell() == 0: f.write("t," + ",".join(KEYS) + "\n")
        while True:
            try:
                s = scrape(); f.write(f"{time.time():.1f}," + ",".join(f"{s[k]:.3f}" for k in KEYS) + "\n"); f.flush()
            except Exception: pass
            time.sleep(2)

def record(cid, name, csv_path, wall):
    rows = [list(map(float, l.split(","))) for l in open(csv_path).read().splitlines()[1:] if l]
    first, last = rows[0], rows[-1]
    d = lambda i: last[i] - first[i]
    tokens, prompt, dec = d(1), d(2), d(3)
    peak = per_request_peak(rows)
    al = 1 + d(4) / d(5) if d(5) > 0 else None
    rec = {"id": cid, "name": name, "tokens": int(tokens), "prompt_tokens": int(prompt), "seconds": round(float(wall)),
           "decode_seconds": round(dec, 1), "tok_s": round(tokens / dec, 1) if dec else 0, "peak_tok_s": round(peak, 1),
           "acceptance_length": round(al, 2) if al else None}
    with open(os.path.join(EV, "contracts.jsonl"), "a") as f: f.write(json.dumps(rec) + "\n")
    rebuild()
    print(json.dumps(rec))

def per_request_peak(rows):
    # decode_time_sum only grows when a request finishes; pi sends one request at a time, so
    # tokens/decode-time between two consecutive completions = that request's decode tok/s
    peak, last = 0.0, rows[0]
    for r in rows[1:]:
        dd, dg = r[3] - last[3], r[1] - last[1]
        if dd > 0:
            if dg >= 200 and dd > 0.3: peak = max(peak, dg / dd)
            last = r
    return round(peak, 1)

def recompute():  # rebuild contracts.jsonl peaks from the raw CSVs (raw CSVs are never modified)
    import glob
    out = []
    for l in open(os.path.join(EV, "contracts.jsonl")):
        r = json.loads(l)
        csvs = sorted(glob.glob(os.path.join(EV, "runs", r["id"] + "-*.csv")))
        if csvs:
            rows = [list(map(float, x.split(","))) for x in open(csvs[-1]).read().splitlines()[1:] if x]
            r["peak_tok_s"] = per_request_peak(rows)
        out.append(json.dumps(r))
    open(os.path.join(EV, "contracts.jsonl"), "w").write("\n".join(out) + "\n")
    rebuild()

def rebuild():
    recs = {}
    for l in open(os.path.join(EV, "contracts.jsonl")):
        r = json.loads(l); recs[r["id"]] = recs.get(r["id"]) and merge(recs[r["id"]], r) or r
    cs = sorted(recs.values(), key=lambda r: r["id"])
    tok = sum(c["tokens"] for c in cs); dec = sum(c["decode_seconds"] for c in cs)
    stats = {"model": "Qwen4-35B-A3B", "quant": "W4A16 (INT4 experts), int8 dense projections",
             "engine": "vLLM, DFlash2 k=7 speculative decoding, sm_86 kernel overlays",
             "hardware": "2x RTX 3090, tensor parallel over PCIe", "power": "200 W / 320 W power caps",
             "agent": "pi (coding agent) driven by contracts; orchestrator wrote spec and tests only",
             "contracts": cs, "total_tokens": tok, "prompt_tokens": sum(c["prompt_tokens"] for c in cs),
             "wall_seconds": sum(c["seconds"] for c in cs),
             "mean_tok_s": round(tok / dec, 1) if dec else 0, "peak_tok_s": max((c["peak_tok_s"] for c in cs), default=0)}
    json.dump(stats, open(os.path.join(EV, "stats.json"), "w"), indent=1)

def merge(a, b):  # a re-run of the same contract adds to it
    m = dict(b)
    for k in ("tokens", "prompt_tokens", "seconds", "decode_seconds"): m[k] = round(a[k] + b[k], 1) if k == "decode_seconds" else a[k] + b[k]
    m["tok_s"] = round(m["tokens"] / m["decode_seconds"], 1) if m["decode_seconds"] else 0
    m["peak_tok_s"] = max(a["peak_tok_s"], b["peak_tok_s"])
    return m

if __name__ == "__main__":
    {"sample": lambda: sample(sys.argv[2]), "record": lambda: record(*sys.argv[2:6]), "recompute": recompute}[sys.argv[1]]()
