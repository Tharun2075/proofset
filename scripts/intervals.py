#!/usr/bin/env python3
"""Wilson 95% intervals for the rates in the README results table.
Reads eval/reports/first-contact.json (per-case first-contact results, made once by
scripts/collect_first_contact.py). Stdlib only, no network.
Rates: "decision right" (the decision matched, evidence not considered) and "full marks"
(100 points: right decision and the exact accepted evidence set).
usage: python3 scripts/intervals.py [--md]     (--md prints the markdown table)"""
import json, math, os, sys

Z = 1.959964


def wilson(k, n, z=Z):
    if n == 0:
        return (0.0, 0.0)
    p = k / n
    d = 1 + z * z / n
    c = (p + z * z / (2 * n)) / d
    h = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d
    return (max(0.0, c - h), min(1.0, c + h))


def main():
    path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "eval", "reports", "first-contact.json")
    data = json.load(open(path))
    md = "--md" in sys.argv
    if md:
        print("| Set | Cases | Decision right | Full marks (100) |\n|---|---|---|---|")
    tot = {"n": 0, "dec": 0, "full": 0}
    rows = list(data.items())
    for label, cs in rows:
        n = len(cs)
        dec = sum(1 for c in cs if c["ok"])
        full = sum(1 for c in cs if c["score"] >= 99.995)
        tot["n"] += n; tot["dec"] += dec; tot["full"] += full
        cells = []
        for k in (dec, full):
            lo, hi = wilson(k, n)
            cells.append(f"{k}/{n} = {100*k/n:.1f}% [{100*lo:.1f}, {100*hi:.1f}]")
        print(f"| {label} | {n} | {cells[0]} | {cells[1]} |" if md else f"{label:15} n={n:3}  decision {cells[0]:34} full {cells[1]}")
    n = tot["n"]
    cells = []
    for k in (tot["dec"], tot["full"]):
        lo, hi = wilson(k, n)
        cells.append(f"{k}/{n} = {100*k/n:.1f}% [{100*lo:.1f}, {100*hi:.1f}]")
    print(f"| All sets | {n} | {cells[0]} | {cells[1]} |" if md else f"{'ALL':15} n={n:3}  decision {cells[0]:34} full {cells[1]}")


if __name__ == "__main__":
    main()
