#!/usr/bin/env python3
"""One-off collector: copies per-case FIRST-CONTACT results (case id, score, reason) out of the
build-round result files into eval/reports/first-contact.json, so scripts/intervals.py can run
in a fresh clone. Usage: python3 scripts/collect_first_contact.py <build-dir>
Only compact fields are kept (no documents, no model text)."""
import json, os, re, sys

B = sys.argv[1] if len(sys.argv) > 1 else "../"
HERE = os.path.dirname(os.path.abspath(__file__))


def cases(path):
    return json.load(open(os.path.join(B, path)))["cases"]


def num(cid):
    # f-da-01 -> 1 ; f-fp-01-a -> 1 ; g-02 -> 2
    return int(next(p for p in reversed(cid.split("-")) if p.isdigit()))


def slim(cs):
    return [{"case_id": c["case_id"], "score": c["score"], "ok": c["reason"] == "ok"} for c in cs]


fresh = cases("cases/fresh/results.json")
h3 = cases("cases/fresh3/PROD-results.json")
out = {
    "cw DEV": slim(cases("rounds/r1/dev-results.json")),
    "cw SEALED": slim(cases("rounds/r1/sealed-results.json")),
    "extra": slim(cases("rounds/b6/extra/results.json")),
    "fresh FDEV": slim([c for c in fresh if num(c["case_id"]) % 2 == 1]),
    "fresh FSEAL": slim([c for c in fresh if num(c["case_id"]) % 2 == 0]),
    "fresh2 G2SEAL": slim([c for c in cases("cases/fresh2/results.json") if c["split"] == "G2SEAL"]),
    "fresh3 H3SEAL": slim([c for c in h3 if c["split"] == "H3SEAL"]),
}
json.dump(out, open(os.path.join(HERE, "..", "eval", "reports", "first-contact.json"), "w"), indent=0)
for k, v in out.items():
    print(k, len(v), round(sum(x["score"] for x in v) / len(v), 2))
