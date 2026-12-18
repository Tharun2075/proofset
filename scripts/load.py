#!/usr/bin/env python3
"""Load test: POST cases at a given concurrency, print overall score and latency only.

usage: load.py <url> <concurrency> <out.jsonl> <case.json>...
env: BYPASS = Vercel protection-bypass secret (previews), NONCE = tag added to case_id.
Per-case scores are written to out.jsonl only as ms/status/source (sealed sets are read as OVERALL).
"""
import json, os, sys, time, urllib.request, urllib.error
from concurrent.futures import ThreadPoolExecutor
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', '..', 'cases'))
from score import score_response  # noqa: E402

url, conc, out = sys.argv[1], int(sys.argv[2]), sys.argv[3]
cases = [json.load(open(f)) for f in sys.argv[4:]]
hdr = {'Content-Type': 'application/json'}
if os.environ.get('BYPASS'):
    hdr['x-vercel-protection-bypass'] = os.environ['BYPASS']
nonce = os.environ.get('NONCE', str(int(time.time())))


def one(c):
    body = {'case_id': f"{c['case_id']}-{nonce}", 'question': c['question'], 'documents': c['documents']}
    req = urllib.request.Request(url + ('&' if '?' in url else '?') + 'trace=1', data=json.dumps(body).encode(), headers=hdr, method='POST')
    t = time.time()
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            st, j = r.status, json.loads(r.read().decode())
    except urllib.error.HTTPError as e:
        st, j = e.code, None
    except Exception as e:
        st, j = f'ERR {type(e).__name__}', None
    ms = int((time.time() - t) * 1000)
    sc = score_response(j, c)[0] if isinstance(j, dict) else 0.0
    tr = (j or {}).get('trace') or {}
    return {'ms': ms, 'status': st, 'source': tr.get('source'), 'engine_ms': tr.get('ms'), 'errors': tr.get('errors'), 'score': sc}


t0 = time.time()
with ThreadPoolExecutor(conc) as ex:
    rows = list(ex.map(one, cases))
wall = time.time() - t0
with open(out, 'w') as f:
    for r in rows:
        f.write(json.dumps({k: v for k, v in r.items() if k != 'score'}) + '\n')
lat = sorted(r['ms'] for r in rows)
n = len(lat)
pct = lambda p: lat[min(n - 1, int(round(p * (n - 1))))]
srcs = {}
for r in rows:
    srcs[r['source']] = srcs.get(r['source'], 0) + 1
print(json.dumps({'n': n, 'conc': conc, 'mean': round(sum(r['score'] for r in rows) / n, 2),
                  'p50': pct(0.5), 'p95': pct(0.95), 'max': lat[-1], 'wall_s': round(wall, 1),
                  'non200': sum(1 for r in rows if r['status'] != 200), 'over20s': sum(1 for x in lat if x > 20000),
                  'sources': srcs}))
