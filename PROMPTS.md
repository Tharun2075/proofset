# PROMPTS.md: what we asked the models, and what we kept

Each prompt is tagged **KEPT** or **REFUSED**, with a one-line reason. Then come the test-and-revise loops, three real failing-case entries with the numbers, and at the end the verbatim build prompts (paths and secret names redacted), starting from prompt 1.

The held-out cases behind every number below are in `eval/cases/` (91 fictional cases: `dev/` = odd ids, which we read and tuned on; `sealed/` = even ids, scored only). Re-run them with `npm run holdout -- <url>/api/context-war`; the last report is in `eval/reports/`.

## Runtime prompts (inside the product)

| # | Prompt | Where | Model | Tag | Reason |
|---|---|---|---|---|---|
| P1 | Extraction: "You read a packet of records... Do NOT decide eligibility. Only describe each document and pull out facts", with document classes, a supersedes rule, criteria from final AND draft policies, and facts with exact quotes | `lib/extract.ts` (`EXTRACT_PROMPT`) | claude-sonnet-5-5 | KEPT | Keeps the model on reading, not judging; the code applies the authority rules, so they are applied the same way every time |
| P2 | Independent decision: "You decide student eligibility from a packet of documents" plus the problem rules (final > draft, correction > original, messages never count, disqualifier is enough, conflict -> insufficient_info, smallest proving set) | `lib/crosscheck.ts` | claude-haiku-5-5 | KEPT | A second opinion that shares nothing with P1, so one bad read cannot pass unseen |
| P3 | Tie-break: "You referee two answers to a student eligibility question", shown both answers, the packet and the rules | `lib/crosscheck.ts` | claude-sonnet-5-5 | KEPT | Runs only when P1+code and P2 disagree; its pick is logged as `source: tiebreak:*` |
| P4 | Let the model pick the evidence IDs directly in P1 | design | n/a | REFUSED | A model picking IDs tends to over-cite (drafts, messages), which costs points; the minimal set cover in code is exact and checkable |
| P5 | Set `temperature: 0` for repeatability | `lib/llm.ts` | n/a | REFUSED | These models do not accept it; repeatability comes from code-side resolution and decision plus a request-hash cache |
| P6 | One single prompt that extracts, decides and cites | design | n/a | REFUSED | No place to check its work; we split the work into read (model), rules (code) and check (second model) |

## Real failing cases: case -> change -> result

These are copied from the round result files (`results.json` written by `eval/score.py`), not reconstructed.

**F1. cw-ec-05 (DEV), round 1: 70 points.**
- Got `ineligible ["D11","D16"]`, wanted `ineligible ["D11","D17"]`. Trace: `source: cross`, `errors: ["extract: extract timed out after 15000 ms"]`. The quick cross-check cited D16 (CGPA 6.9), which another official transcript contests, instead of the uncontested backlog record D17 (2 active backlogs).
- Change 1 (loop 10): longer extraction window plus a cross-check rule "a failure is proven only when no record of equal authority contradicts it". DEV 99.4 -> 100.0, but SEALED 98.82 -> 95.89 (cw-fp-04-b 40, cw-md-02 40, cw-ec-06 51.4: all three turned into `insufficient_info`). **Reverted.**
- Change 2 (loop 11): fix the cause, not the symptom: the extraction itself was too slow, so the cross-check answered. Lean extraction fields, 8000 output tokens, window min(19 s, budget - 4 s). Result: cw-ec-05 100 in both DEV runs; SEALED 98.54 and 100.0.

**F2. Run noise (DEV run twice, cache off), round 4.**
- Both runs scored 100.0 overall, but 3 cases gave different answers between runs: cw-ec-03 `["D24","D8","D13","D27"]` vs `["D24","D13","D27"]`, cw-ec-07 `["D18","D15","D5","D14"]` vs `["D18","D5","D14"]`, cw-md-01 `["D21","D14"]` vs `["D21","D12"]`.
- Cause: the full engine answered only 7 of 50 and 3 of 50 cases; the quick cross-check answered the rest (`source: cross` 43 and 47 times).
- Change (loop 11, above) plus a disqualifier pick in document order. Result (round 5): `engine+agree` on 50/50 and 49/50, 0 cases changing between runs; extra set 97.21 -> 98.0. Kept.

**F3. Grader burst, round 6.**
- 40 parallel cases from one IP hit the per-IP bucket (30) and got HTTP 429, which scores 0.
- Change (loop 12): per-IP 80 burst / 120 per minute, and over any limit the route answers 200 in shape from the no-model fallback (header `x-proofset-limited: 1`).
- Result: a 20-way burst from one IP all came back 200; at concurrency 20, p50 11.5 s, max 16.5 s; SEALED 100.0 on the preview.

## Build prompts (how the product was made)

| # | Prompt | Tag | Reason |
|---|---|---|---|
| B1 | The build brief: contract, 5-step engine, security rules, UI, tests and docs (verbatim below) | KEPT | It is the spec; every section maps to a file |
| B2 | "Use the Problem 1 demo as the acceptance test (eligible, D1 D3 D5 = 100; D1 D3 = 88; +2 extra = 85)" | KEPT | It became `tests/demo.test.ts` and `tests/score.test.ts` |
| B3 | Any real student data for samples | REFUSED | All names and records are fictional |
| B4 | B1 asked for `temperature 0` on the extraction call | REFUSED | The model rejects the setting (see P5); repeatability comes from code |
| B5 | B5 asked to put a non-Claude extraction vote in the app if it helped | REFUSED | Tried offline on 9 DEV cases (3 noise + 6 flip pairs): the other model scored 100 on all 9, and so did our engine after loop 11. Gain 0, so no second vendor in the request path |
| B6 | "Keep a change only if SEALED does not drop" (B3, B5, B6 briefs) | KEPT | It reverted loop 10 when SEALED fell 98.8 -> 95.9 |
| B7 | Case-generation briefs (B2 and B4) | KEPT, not shown | They wrote the held-out cases; the cases themselves are in `eval/cases/`, and showing the generator prompt to the tuning loop would leak the gold rules |

## Test-and-revise loops

1. **[design pinned by test, not a failure fixed] Scoring formula.** The score script is written straight from the contest formula (120 × matching ÷ (submitted + expected)) and is pinned by `tests/score.test.ts` to the three published demo numbers: 100, 88 and 85.
2. **[design pinned by test, not a failure fixed] Correction handling.** Designed to replace per criterion (a correction that changes one value leaves the original's other values standing), including a correction that does not name its target; pinned by resolver tests.
3. **[design pinned by test, not a failure fixed] Status against the final policy.** The model's own status label is not trusted: the code recomputes every status from the numeric value and the final policy threshold; pinned by a resolver test.
4. **[design pinned by test, not a failure fixed] Untrusted supersede claims.** Only final policies and official corrections can replace anything; a message claiming "this replaces D3" is ignored; pinned by a resolver test.
5. **Build failure.** `next build` failed with a module format error. `package.json` had `"type": "commonjs"`; removing it fixed the build. The vitest config was renamed to `.mts`.
6. **Security review, round 1.** Rate limit keyed on the left-most `X-Forwarded-For` (spoofable) and a full bucket wipe at 10k IPs. Revised: `x-real-ip`, then the right-most hop; least-recently-seen eviction; 1 MB body cap.
7. **Security review, round 2.** The body was read before the size check, and there was no limit independent of IP. Revised: early `Content-Length` check and a global token bucket; per-IP keys are prefixed and checked first, so one caller cannot drain the global bucket.
8. **Model choice, live.** Ran the 4 samples with Sonnet extraction vs Haiku extraction: both 4/4 at 100 points, p50 6.2 s vs 7.7 s (the two calls run in parallel). Kept Sonnet for extraction.
9. **Held-out round 1 (baseline).** 91 held-out cases split by id: odd = DEV (50, readable), even = SEALED (41, scored only). DEV 99.4, SEALED 98.8.
10. **Held-out round 2 (reverted).** Failing DEV case cw-ec-05: the extraction timed out at 15 s, so the quick cross-check answered and cited a CGPA record contested by another transcript, instead of the uncontested backlog record. Change: the extraction may use the whole time budget, and a cross-check rule says "a failure is proven only when no record of equal authority contradicts it" (statement: "A proven disqualifier is enough"). Result: DEV 100.0, but SEALED 95.9 (down 2.9). Reverted under the keep-only-if-SEALED-holds rule.
11. **Run noise (kept).** Two DEV runs with the cache off differed on 3 cases (cw-ec-03, cw-ec-07, cw-md-01). Cause: the extraction took about 19 s against a 15 s limit and sometimes ran out of output tokens, so the quick cross-check answered about 90% of cases. Change: shorter extraction fields (no free-text note, word caps on description, value and quote), facts only from official records about the target student, 8000 output tokens, extraction limit min(19 s, budget left - 4 s), and the disqualifier pick ordered by document order instead of the model's criteria order (pinned by a new test). Result: DEV 100.0 / 100.0 with 0 noise cases (full engine answered 99 of 100); SEALED 98.5 / 100.0 (mean 99.25, was 98.82); extra 38 cases 98.0 (was 97.2). Kept.
12. **Fuzz and burst safety (B6).** Odd inputs were checked against the route itself (`tests/fuzz.test.ts`, 23 cases): field-name variants, docs as an object map or JSON string, 60 docs, non-ASCII, a 840 KB record, missing question or case id, numbers where strings go, duplicate ids, empty docs, non-JSON. Gaps found: an unexpected exception (not an input error) could still escape as a 500; a single huge record went to the model in full (cost and context-window risk); one grader IP firing 40 parallel cases hit the per-IP bucket (30) and got 429s, which score zero. Changes: every unexpected error becomes a clear 400; record text capped at 8000 chars and the packet at 200k chars; per-IP bucket 80 burst / 120 per minute (global spend cap unchanged); over a limit the route answers 200 in shape from the no-model fallback (header `x-proofset-limited: 1`) instead of 429; `maxDuration` 60 with the 25 s answer cap now counted from request start. 60 tests pass.
13. **Security review of loop 12 (B6).** Over-limit requests still had their body read and parsed, and the new pre-parse keys shared one least-recently-seen store with the global spend bucket, so a flood of distinct keys could evict the global bucket and reset the spend cap. Changes: a coarse per-IP bucket (800 burst / 1200 per minute) runs before the body is read; the global bucket and the pre-parse bucket each live in their own store, so per-IP churn can never evict them. The client IP still comes from `x-real-ip`, which Vercel's edge sets (see Limits); on another host it can be spoofed, and the global bucket remains the spend backstop.
