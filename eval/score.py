#!/usr/bin/env python3
"""Held-out scorer for the Context War eligibility API (Problem 1).

usage: python3 eval/score.py <url> [cases_dir]      (npm run holdout -- <url> [cases_dir])
       python3 eval/score.py --selftest

<url> is the full endpoint, e.g. https://proofset-green.vercel.app/api/context-war
cases_dir defaults to eval/cases (all 91: dev/ = odd ids, sealed/ = even ids); it is read recursively.
The report goes to eval/reports/last-<dir name>.json. Optional env PROOFSET_BYPASS sends a Vercel
preview-protection bypass header (not needed for the public production URL).

Per case: decision correct = 40; evidence = min(60, 120*matching/(submitted+expected)),
best over the accepted sets. Invalid response (duplicate, unknown or missing IDs,
empty, more than 5, bad decision, HTTP/JSON error) scores 0. Stdlib only.
"""
import glob
import json
import os
import sys
import urllib.request
from collections import defaultdict

DECISIONS = {"eligible", "ineligible", "insufficient_info"}


def score_response(resp, case):
    """Return (score, reason). resp is the parsed JSON body (or None)."""
    if not isinstance(resp, dict):
        return 0.0, "invalid: body is not a JSON object"
    dec = resp.get("decision")
    ev = resp.get("evidence", resp.get("evidence_ids"))  # statement names it "evidence"
    if dec not in DECISIONS:
        return 0.0, f"invalid: decision {dec!r}"
    if not isinstance(ev, list) or not ev:
        return 0.0, "invalid: evidence missing or empty"
    if len(ev) > 5:
        return 0.0, f"invalid: {len(ev)} evidence ids (>5)"
    if not all(isinstance(e, str) for e in ev):
        return 0.0, "invalid: evidence ids must be strings"
    if len(set(ev)) != len(ev):
        return 0.0, "invalid: duplicate evidence ids"
    known = {d["id"] for d in case["documents"]}
    unknown = [e for e in ev if e not in known]
    if unknown:
        return 0.0, f"invalid: unknown ids {unknown}"
    exp = case["expected"]
    s = 40.0 if dec == exp["decision"] else 0.0
    sub = set(ev)
    best = 0.0
    for gold in exp["accepted_evidence_sets"]:
        g = set(gold)
        best = max(best, min(60.0, 120.0 * len(sub & g) / (len(sub) + len(g))))
    reason = "ok" if s else f"wrong decision {dec} (want {exp['decision']})"
    return s + best, reason


def post(url, payload, timeout=60):
    headers = {"Content-Type": "application/json"}
    if os.environ.get("PROOFSET_BYPASS"):
        headers["x-vercel-protection-bypass"] = os.environ["PROOFSET_BYPASS"]
    req = urllib.request.Request(url, data=json.dumps(payload).encode(), headers=headers, method="POST")
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read().decode())


def load_cases(d):
    out = []
    for f in sorted(glob.glob(os.path.join(d, "**", "*.json"), recursive=True)):
        try:
            j = json.load(open(f))
        except Exception:
            continue
        if isinstance(j, dict) and "documents" in j and "expected" in j:
            out.append(j)
    return out


def run(url, d):
    cases = load_cases(d)
    if not cases:
        sys.exit(f"no cases in {d}")
    rows, bycat = [], defaultdict(list)
    for c in cases:
        payload = {"case_id": c["case_id"], "question": c["question"], "documents": c["documents"]}
        try:
            resp = post(url, payload)
            sc, why = score_response(resp, c)
        except Exception as e:  # HTTP error, timeout, bad JSON
            resp, sc, why = None, 0.0, f"invalid: {type(e).__name__}: {e}"[:200]
        rows.append({"case_id": c["case_id"], "category": c["category"], "score": round(sc, 2),
                     "reason": why, "expected": c["expected"], "response": resp})
        bycat[c["category"]].append(sc)
    overall = sum(r["score"] for r in rows) / len(rows)
    print(f"{'category':22} n   avg")
    for cat in sorted(bycat):
        v = bycat[cat]
        print(f"{cat:22} {len(v):<3} {sum(v)/len(v):6.1f}")
    print(f"OVERALL {overall:.1f} / 100  ({len(rows)} cases)")
    print("10 worst:")
    for r in sorted(rows, key=lambda r: r["score"])[:10]:
        got = r["response"] if isinstance(r["response"], dict) else {}
        print(f"  {r['case_id']:12} {r['score']:6.1f}  {r['reason']}  got={got.get('decision')} {got.get('evidence', got.get('evidence_ids'))}"
              f" want={r['expected']['decision']} {r['expected']['accepted_evidence_sets'][0]}")
    rep = os.path.join(os.path.dirname(os.path.abspath(__file__)), "reports")
    os.makedirs(rep, exist_ok=True)
    out = os.path.join(rep, f"last-{os.path.basename(os.path.normpath(d))}.json")
    json.dump({"url": url, "at": __import__("datetime").datetime.now(__import__("datetime").timezone.utc).isoformat(timespec="seconds"),
               "overall": round(overall, 2),
               "by_category": {k: round(sum(v)/len(v), 2) for k, v in bycat.items()},
               "cases": rows}, open(out, "w"), indent=1)
    print(f"wrote {out}")
    return overall


def selftest():
    docs = [{"id": f"D{i}", "text": "x"} for i in range(1, 9)]
    case = {"documents": docs, "expected": {"decision": "eligible",
                                            "accepted_evidence_sets": [["D1", "D3", "D5"]]}}
    checks = [
        ({"decision": "eligible", "evidence": ["D1", "D3", "D5"]}, 100.0),
        ({"decision": "eligible", "evidence": ["D1", "D3"]}, 88.0),
        ({"decision": "eligible", "evidence": ["D1", "D3", "D5", "D7", "D8"]}, 85.0),
        ({"decision": "ineligible", "evidence": ["D1", "D3", "D5"]}, 60.0),
        ({"decision": "eligible", "evidence": ["D1", "D1"]}, 0.0),
        ({"decision": "eligible", "evidence": ["D99"]}, 0.0),
        ({"decision": "eligible", "evidence": []}, 0.0),
        ({"decision": "eligible"}, 0.0),
        ({"decision": "eligible", "evidence": ["D1", "D2", "D3", "D4", "D5", "D6"]}, 0.0),
        ({"decision": "maybe", "evidence": ["D1"]}, 0.0),
    ]
    ok = True
    for resp, want in checks:
        got, why = score_response(resp, case)
        flag = "PASS" if abs(got - want) < 1e-9 else "FAIL"
        ok &= flag == "PASS"
        print(f"{flag} want={want:5.1f} got={got:5.1f} {resp.get('evidence')} {why}")
    print("SELFTEST", "OK" if ok else "FAILED")
    return ok


if __name__ == "__main__":
    if len(sys.argv) >= 2 and sys.argv[1] == "--selftest":
        sys.exit(0 if selftest() else 1)
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    run(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else os.path.join(os.path.dirname(os.path.abspath(__file__)), "cases"))
