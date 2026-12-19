#!/usr/bin/env python3
"""Trivial no-model baselines, scored with the same scorer as the app (eval/score.py).

usage: python3 scripts/baselines.py                       # cw DEV + cw SEALED (eval/cases)
       python3 scripts/baselines.py LABEL=GLOB[@odd|@even] ...   # any case files

Each baseline answers every case without reading it the way the app does:
  always-insufficient : decision insufficient_info, evidence = the policy document only
                        (first document whose text says "policy" and not "draft",
                        preferring one that says "final"; else D1)
  always-eligible-all : decision eligible, evidence = the first 5 documents that name
                        the person in the question or say "policy" (else the first 5)
  first-5-docs        : decision eligible, evidence = the first 5 documents in the packet
@odd / @even keeps only case ids whose trailing number is odd / even (the DEV / SEALED split).
Stdlib only; no network, no model calls.
"""
import glob
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "eval"))
from score import score_response  # noqa: E402  (same formula as the held-out runner)


def policy_doc(docs):
    pol = [d for d in docs if "policy" in d["text"].lower() and "draft" not in d["text"].lower()]
    final = [d for d in pol if "final" in d["text"].lower()]
    pick = (final or pol or docs)[0]
    return pick["id"]


def person_tokens(question):
    # capitalised words in the question, minus the first word and common question words
    words = re.findall(r"\b[A-Z][a-z]+\b", question)
    stop = {"Is", "Does", "Can", "Will", "Should", "Has", "Do", "The", "For", "Drive", "Campus"}
    return [w for w in words[:3] if w not in stop][:2]


def always_insufficient(case):
    return {"decision": "insufficient_info", "evidence": [policy_doc(case["documents"])]}


def always_eligible_all(case):
    docs = case["documents"]
    names = person_tokens(case["question"])
    rel = [d["id"] for d in docs
           if "policy" in d["text"].lower() or any(n in d["text"] for n in names)]
    ids = rel[:5] or [d["id"] for d in docs[:5]]
    return {"decision": "eligible", "evidence": ids}


def first_five(case):
    return {"decision": "eligible", "evidence": [d["id"] for d in case["documents"][:5]]}


BASELINES = [("always-insufficient", always_insufficient),
             ("always-eligible-all", always_eligible_all),
             ("first-5-docs", first_five)]


def load(spec):
    split = None
    if "@" in spec:
        spec, split = spec.rsplit("@", 1)
    if os.path.isdir(spec):
        spec = os.path.join(spec, "**", "*.json")
    out = []
    for f in sorted(glob.glob(spec, recursive=True)):
        try:
            c = json.load(open(f))
        except Exception:
            continue
        if not (isinstance(c, dict) and "documents" in c and "expected" in c):
            continue
        if split:
            m = re.search(r"(\d+)$", c["case_id"])
            if not m or (int(m.group(1)) % 2 == 1) != (split == "odd"):
                continue
        out.append(c)
    return out


def main(args):
    if not args:
        root = os.path.join(HERE, "..", "eval", "cases")
        args = [f"cw-DEV={root}/dev", f"cw-SEALED={root}/sealed"]
    print(f"{'set':14} {'n':>3}  " + "  ".join(f"{n:>19}" for n, _ in BASELINES))
    result = {}
    for a in args:
        label, spec = a.split("=", 1)
        cases = load(spec)
        if not cases:
            sys.exit(f"no cases for {a}")
        row = {}
        for name, fn in BASELINES:
            row[name] = round(sum(score_response(fn(c), c)[0] for c in cases) / len(cases), 1)
        result[label] = {"n": len(cases), **row}
        print(f"{label:14} {len(cases):>3}  " + "  ".join(f"{row[n]:>19.1f}" for n, _ in BASELINES))
    return result


if __name__ == "__main__":
    main(sys.argv[1:])
