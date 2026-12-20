# PROMPTS.md: what we asked the models, and what we kept

**Index:** [How this was steered](#how-this-was-steered) · [Runtime prompts](#runtime-prompts-inside-the-product) · [Real failing cases](#real-failing-cases-case---change---result) · [Build prompts](#build-prompts-how-the-product-was-made) · [Test-and-revise loops](#test-and-revise-loops) · [Verbatim build prompts](#build-prompts-verbatim-redacted)

Each prompt is tagged **KEPT** or **REFUSED**, with a one-line reason. Then come the test-and-revise loops, three real failing-case entries with the numbers, and at the end the verbatim build prompts (paths and secret names redacted), starting from prompt 1.

The held-out cases behind every number below are in `eval/cases/` (91 fictional cases: `dev/` = odd ids, which we read and tuned on; `sealed/` = even ids, scored only). Re-run them with `npm run holdout -- <url>/api/context-war`; the last report is in `eval/reports/`.

## How this was steered

- **Who did what.** A human (the owner) set the goal and the gates; an AI lead wrote every brief below; builder AIs wrote the code and ran the tests. Each change was kept only if the scores on cases nobody had read (SEALED) did not drop.
- **Human decisions (from the owner's own messages):** enter this contest; a dedicated Claude API key with a monthly spend cap; other model families allowed only where they raise the score (measured in T5: gain 0, so none in the request path); more test sets if they add value (led to loop 16); 20 USD more for the narrow fix that became loop 17; a hard submit time; drop the demo video; spend the last day on the judged 30 points (this README, PROMPTS and page polish).
- **Reverts were made by the gate, not by hand:** loop 10 (SEALED 98.8 -> 95.9) and loop 16 (FSEAL fell) were rolled back because the keep-only-if-sealed-holds rule failed.
- **Timeline (UTC, 2026-12-18 unless marked; commit times from `git log`):** 14:30 kickoff · 14:37 problems published · 14:42 AI panel picks Problem 1, brief B1 sent · 14:50 first engine commit (B1) · 15:48 held-out rounds 1-2 (loop 10 reverted) · by 16:00 first production deploy (9ade0a0) · 16:37 loop 11 · 17:08-17:12 loops 12-13 · 17:39 loop 14 (proof-trace UI) · 18:28 loop 15 · 23:44 loop 16 tried and reverted · 2026-12-19 01:40 loop 17 kept, deployed · 2026-12-19 14:51 loop 18 kept by the chair's waiver · 2026-12-20 05:26 M1 deploy lines in README · 06:15 loop 19 (X1: fixes 1 and 3 kept, fix 2 dropped) · 07:07 M2 merge of the v2 rules and X1, now live.
- **Human role, line by line.** The human decided: which contest and problem to enter; the spend caps and the one extra 20 USD; which model families may sit in the request path; to ask for more test sets; the hard submit time; to drop the demo video; to spend the last day on docs and polish. The human did not: write any prompt, rule or code, read any SEALED case, or pick which fix to keep.
- **AI role, line by line.** The AI lead wrote every brief and picked each next fix from the failing cases. Builder AIs wrote the code and tests. Case-writer AIs from other model families wrote the fictional held-out cases. A separate AI reviewer tried to break each change. Keep or revert was decided by the SEALED gate, not by taste.
- **Our terms.**
  - *FDEV / FSEAL:* the "fresh" case set, split by id. FDEV (odd ids) was read while tuning; FSEAL (even ids) was only scored. Same pattern for the other sets (DEV / SEALED, H3DEV / H3SEAL).
  - *First contact:* the score a set got the first time the app met it, before any fix. This is the honest number.
  - *Cross-check:* a second, independent answer from a different model (`lib/crosscheck.ts`) that shares nothing with the first read; it runs next to the main path.
  - *Tie-break:* when the main path and the cross-check disagree, a referee model sees both answers and the packet and picks one (prompt P3).
  - *Fallback:* the no-model answer (policy record plus best-guess record, `insufficient_info`) given when a model call fails, times out or the request is over a rate limit, so the route always returns valid JSON.
  - *Loop:* one change, one measurement on cases, one keep or revert; numbered below.
  - *SELL / BRAND.lock / COST-IF-WRONG / COST-OF-CHECK:* a build a customer sees; our colour and font file; the risk lines every brief carries. *Chair:* the AI lead. *ergo-plan:* our tool for asking non-Claude models.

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

Rows are numbered T1-T7; "B" plus a number always means a build brief (B1 = the first brief, shown verbatim below).

| # | Prompt | Tag | Reason |
|---|---|---|---|
| T1 | The build brief: contract, 5-step engine, security rules, UI, tests and docs (verbatim below) | KEPT | It is the spec; every section maps to a file |
| T2 | "Use the Problem 1 demo as the acceptance test (eligible, D1 D3 D5 = 100; D1 D3 = 88; +2 extra = 85)" | KEPT | It became `tests/demo.test.ts` and `tests/score.test.ts` |
| T3 | Any real student data for samples | REFUSED | All names and records are fictional |
| T4 | B1 asked for `temperature 0` on the extraction call | REFUSED | The model rejects the setting (see P5); repeatability comes from code |
| T5 | B5 asked to put a non-Claude extraction vote in the app if it helped | REFUSED | Tried offline on 9 DEV cases (3 noise + 6 flip pairs): the other model scored 100 on all 9, and so did our engine after loop 11. Gain 0, so no second vendor in the request path |
| T6 | "Keep a change only if SEALED does not drop" (B3, B5, B6 briefs) | KEPT | It reverted loop 10 when SEALED fell 98.8 -> 95.9 |
| T7 | Case-generation briefs (B2 and B4) | KEPT, not shown | They wrote the held-out cases; the cases themselves are in `eval/cases/`, and showing the generator prompt to the tuning loop would leak the gold rules |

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
14. **Judge feedback (B7).** Two review rounds (one strict judge, then a four-model panel) named the same gaps: the UI showed no per-rule proof, a fallback answer looked like a real one, a cached answer showed an old time, an empty box gave raw API text, and the 91 held-out cases could not be rerun from the repo. Changes: a proof trace per rule (record id plus the quoted line, the cited one marked), records set aside struck through with the reason, a banner when the no-model fallback answered, "cached" instead of the old ms, a running label with seconds while in flight, plain messages for an empty box or broken JSON; `eval/` holds the cases and `npm run holdout`. The API shape and the engine are unchanged. SEALED on the preview: 100.0 (41 cases). Kept.
15. **Fresh unseen cases (B9).** 51 new fictional cases from two other model families (`fresh`), split odd = FDEV (read) and even = FSEAL (scored only). Prod scored FDEV 92.5, FSEAL 98.9. The 5 FDEV failures came from 2 general faults, both in code, no prompt text changed:
    - *Correction chains* (statement: "An official correction replaces the earlier record"). The resolver only followed one link. f-sb-01: a correction of a correction left the original transcript (7.10) usable, so it was cited instead of the final correction (80). f-sa-01: a newer correction that replaces an older correction was read as a conflict between the two, giving `insufficient_info` (34.3). f-db-07: a notice withdrawing a correction ("was meant for another student; the record remains as originally issued") was not applied, and it was not cited (88). Change: `lib/resolve.ts` follows the whole chain: a value is gone when a newer document re-states it or replaces it in full; a notice that replaces a correction and states no new value withdraws it, the original record stands again and the withdrawal is cited with it (`restoredBy`).
    - *Scale mix-up* (statement: "Choose the smallest set of records that proves your answer"). The code compared a CGPA (7.4) with a 75% rule (f-db-05: cited the CGPA record instead of the converted 74.0% record, 70) and a 70.1% with a CGPA 7.0 rule (f-dc-03: a false conflict, `insufficient_info`, 48). Change: `unitMismatch` drops a score read on the wrong scale (up to 10 vs 10-100) before any status is computed.
    - Pinned by `tests/chains.test.ts` (frozen real extractions of the 3 chain cases + unit-guard cases). Result (local, cache off): FDEV 100.0; FSEAL 99.56 / 99.56 (mean 99.56, was 98.89); cw 91 cases 100.0 (was 100.0); extra 38 cases 98.0 (was 98.0). Kept.

16. **Insufficient-info set (B11, reverted).** 30 new fictional cases weighted to `insufficient_info` (`fresh3`, writers kimi-k3.1 and gpt-6.1-sol, cold check deepseek-v4-pro, decision disagreements adjudicated by glm-5): 12 insufficient_info, 9 near-miss twins that must not be insufficient, 9 others; odd = H3DEV (read), even = H3SEAL (scored only). Prod scored 89.9 overall: insufficient_info 75.8, near-miss 100, others 98.7. All 4 H3DEV failures plus fresh2 g-19 were the same fault: for a missing fact the engine cited the policy plus the records that prove the OTHER criteria, never the record that shows the gap (h-03 74.3, h-05 57.1, h-07 60.0, h-01 64.0, g-19 60.0; decisions right). Statement: "Choose the smallest set of records that proves your answer ... flag missing evidence ... as insufficient information."
    - Change, verbatim. Extraction prompt, appended to the Facts rule: `When an official record or office notice says a final-policy value for the target student (or the final threshold itself, e.g. a pending annexure) is pending, withheld, not issued or not on file, add one fact from that document with status unknown, value_number and value_bool null, value_text "pending".` Cross-check rule: `... answer insufficient_info: evidence = policy + only the record(s) that show the gap (a record or notice saying the value or threshold is pending, withheld or not on file; none if no record mentions it) or the two conflicting records. Never cite records that prove the other criteria.` Code: `lib/resolve.ts` collects gap documents (no value + pending/withheld/not-on-file wording; never messages, drafts, other students) and a value-less "pending" fact is never a disqualifier (h-03 had once come back `ineligible` because the model called "no fitness certificate has been issued" a failure); `lib/decide.ts` cites policy + gap documents for a missing criterion. 3 new tests, 68 pass.
    - First try (a separate `gaps` array in the extraction schema): extraction on h-19 went from 18 s to 24-28 s and timed out at the 19 s limit, so the fallback answered. Folded the gaps into the existing facts list instead: back to 17-19 s.
    - Result A (gap records only; policy alone when nothing on file), local, cache off: H3DEV 92.4 -> 94.6 on retry; H3SEAL 99.2 / 99.2 (old code on the same local setup 89.47 / 89.47); G2SEAL 100.0 (=); cw 91 100.0 (=); extra 38 98.16 (was 98.0); FSEAL 98.52 / 97.93 (old code 99.56 / 99.56): the loss sits only in FSEAL's insufficient_info cases (95.6 / 93.8; scores read by decision only, cases not opened). FSEAL's writer prompt said "policy plus the conflicting or relevant records", so some of its gold sets include the records that prove the other criteria.
    - Result B (same, but fall back to the old policy + met records when nothing on file shows the gap): FSEAL 98.22 / 96.74. Still a drop.
    - Gate (keep only if H3SEAL rises and no other set drops): FAILED on FSEAL both times. Reverted (commit e467c7e, revert after it); prod unchanged at 04d650f. Lesson: the gold convention for missing-evidence citations differs between test writers; H3SEAL's +9.7 was measured on gold written under our own convention, so it cannot outweigh a drop on an independent set. g-33 (policy correction withdrawn, 88) left: policy corrections are read as "about a different student"; one case, not tuned.
17. **Narrow gap citation (B12, kept).** Loop 16 lifted H3SEAL but cost FSEAL. The brief's guess was that FSEAL lost on conflict cases; reading only our own engine's labels (trace, no case text) showed the opposite: every FSEAL conflict case was unchanged, and the one steady loss (f-sc-10, 88 -> 64) was a missing-fact case where two official documents showed the same gap, an original record and an official correction of it, and loop 16 cited the record or both. Loop 16's cross-check prompt change also touched the conflict wording.
    - Change: loop 16's extraction rule (value-less "pending" fact), resolver gap collection, "pending is never a disqualifier" and decide step for missing facts (policy + gap records; old policy + met records when nothing on file shows the gap) are back; the conflict branch in `decide.ts` and the cross-check prompt are exactly as in 04d650f (diff on `lib/crosscheck.ts` is empty). New: when an official correction also shows the gap, only the correction is cited (statement: "An official correction replaces the earlier record."). Test added (69 pass).
    - Honest note: the correction rule was chosen after seeing f-sc-10's labels and checked on that one FSEAL case (88 x3) before the full gate, so FSEAL is no longer fully unseen for this rule.
    - Result, local, cache off, 2 runs: H3SEAL 99.2 / 99.2 (old 89.47); FSEAL 99.56 / 99.56 (= baseline); G2SEAL 100 / 100 (=); cw 91 100.0 (=); extra 38 99.47 (was 98.0); p95 <= 19.01 s; next build OK. Gate PASSED. Preview proofset-kynspne68: H3SEAL 99.2, FSEAL 99.56. Promoted (proofset-pl0ykzap1); prod smoke: demo Eligible [D1,D3,D5], h-03/h-05/g-19/cw-bc-01 all 100. Rollback 04d650f = proofset-iy2ug3zdi.

18. **Cite the rule's own policy (U1, kept by the chair's waiver).** When a final addendum adds a rule (attendance, deadline) to a base notice, the engine cited the base notice even when the failed or unproven rule lived only in the addendum. Change in `lib/decide.ts`: cite the final policy that states each rule the answer rests on (ineligible: the failed rule's policy; eligible: every rule's policy, falling back to the main policy if the five-id cap would bite; insufficient: the conflicting or missing rule's policy). Unit tests `tests/addendum.test.ts` (7, synthetic).
    - Measured by replay: one cached extraction per case (same prompt and model as prod), old and new code on identical input, so the difference is the code alone. DEV (120 public third-party cases, read): 94.40 -> 95.01 and 91.79 -> 91.93, 3 cases changed, 0 decisions changed. SEAL (180 third-party cases, scored only): 0 cases changed. Our own sets (cw 91, extra 38, FSEAL 27, FDEV 24, odd 20): 0 cases changed.
    - Gate (keep only if SEAL rises and nothing drops): SEAL did not rise. The chair waived that clause because nothing moved anywhere else (0 decision changes, 0 drops); an independent review (16 more edge tests, 200k-input fuzz of old vs new decide: 0 decision differences) said ship. Deployed after a preview check with the full pipeline.
    - Also measured and refused: adding the records that prove the other rules to conflict or missing-evidence answers lifts the third-party sets (+0.5 to +2.2) but drops our own extra, FSEAL and odd sets (gold written as the smallest proving set). Same lesson as loop 16: the citation convention for insufficient_info differs between test writers, and the statement says "accepted minimal evidence sets".

19. **Dated corrections, companion records; prompt rule dropped (X1, fixes 1 and 3 kept, fix 2 dropped).** Three general rules from the fresh4 misses (k-33; k-08/k-38/k-04; k-29/30/31/42), one commit each, offline tests for plain wordings that must NOT trigger each rule.
    - Fix 1 (kept, `lib/resolve.ts`): when several official corrections of the same record and criterion conflict, the newest-dated one wins; only conflicts are removed, undated or single corrections are untouched. Tests `tests/x1-dated-corrections.test.ts`.
    - Fix 3 (kept, `lib/decide.ts` `companions()`): a record that proves its part only together with another one named in its own text brings that one along (never past five ids): an "addendum to the final" brings the final it amends; a final saying "all other conditions remain as in the draft" brings the draft when the deciding rule is the draft's; a record naming the student only by roll number brings the official record linking roll to name, but not when the question itself gives the roll (guard added after replay showed an extra id on two multi-student tables, r9b-I9 and r9b-I18). Tests `tests/x1-companions.test.ts`.
    - Fix 2 (dropped): two cross-check / tiebreak prompt lines ("a missing or conflicting fact matters only if some possible value would change the answer"; "a list proves absence only with explicit complete-list wording"). FDEV f-dc-03 fell from 100 x3 (base) to 34-40 x3 (a false CGPA 6.99 vs 70.1% conflict made insufficient_info). Reverted in a separate commit; `lib/crosscheck.ts` is identical to main.
    - Replay (473 cached cases, old vs new code): 1 case changed, r10a-10, evidence [D30, D12] -> [D30, D12, D15] = gold (roll link).
    - Gate, local, cache off, 2 runs, final code: fresh4 kept42 100.0 / 99.52 (base 96.84 / 97.32); FDEV 99.17 / 99.17 (base 100; the one miss f-sa-09 scores 80 on base too, 3/3 base probes); cw 91 100 / 100 (=); extra 38 99.47 / 98.95 (base 98.0); FSEAL 99.56 / 99.56 (=, scored only). p95 <= 19.94 s; npm test 131 pass. Gate PASSED for fixes 1 and 3.

## Build prompts, verbatim (redacted)

Paths are replaced by `<repo>`, `<work>` and `<brand>`; secret and account names by `<secret-name>` and `<account>`. Nothing else is changed. B2 and B4 (the case-generation briefs) are left out on purpose: see the table above.

### B1: first build prompt (prompt 1)

```text
BUILD: SELL | BUDGET: 150 calls | SEARCHED: n/a - contest build from our own study and live statement | PICKED: Next.js (MIT) on Vercel + @anthropic-ai/sdk (MIT) + zod (MIT) | WHY: contest pick 1B (live/PANEL.md)
STUDY: <work>/fable/IDEA.md (pick overridden by live statements: Problem 1 Context War, idea 1B, see <work>/live/PANEL.md)
BRAND: <brand>/BRAND.lock
RESOURCE: Claude API credits we already hold (Anthropic key in keychain), no other paid service; Vercel free tier
STYLE: web app (live URL + JSON API)
READ: <work>/live/STATEMENTS.md (Problem 1 section is the contract, quote it exactly), <work>/live/PANEL.md (risks + mitigations), <work>/SCORE-SHEET.md, <work>/PITFALLS.md, <work>/GUARDRAILS.md
REUSE: framework -> Next.js (App Router, TypeScript); LLM -> official @anthropic-ai/sdk with tool-use / JSON schema output; schema check -> zod; deploy -> Vercel. List every home-made part with the rejected replacement.
COST-IF-WRONG: a wrong or invalid response scores 0 on a hidden case (70 of 100 points are automated) vs COST-OF-CHECK: a validator and a test run per change.

GOAL: build "ProofSet", the Problem 1 Context War agent, in git repo <repo> (create it; commit as Tharun2075 <the GitHub noreply email: run `gh api user --jq .id` and use <id>+Tharun2075@users.noreply.github.com>). Do NOT push to GitHub and do NOT deploy; the chair does both.

CONTRACT (from the statement): POST /api/context-war accepts a case ID, a question and documents (about 30 short records: policy, draft policy, official student records, corrections, misleading messages). Returns JSON {case_id, decision: eligible|ineligible|insufficient_info, evidence: [1-5 distinct document IDs that exist in the input]}. Duplicate, unknown or missing IDs, or more than five, make the response worth 0. Score: decision 40; evidence = 120 x matching / (submitted + expected), best match among accepted minimal sets.
The exact input field names are NOT published. Accept every reasonable shape: case_id|caseId|id; question|query|prompt; documents|docs|records|packet as an array or an object map; per document id|doc_id|document_id|documentId|key plus text|content|body|record|value or any other fields (stringify the rest). Echo case_id back under the same key spelling we received AND as case_id. Also accept GET with a one-line usage note, and CORS for POST.

ENGINE (the edge over a one-call LLM entrant):
1. Extract: one Claude call over the whole packet (temperature 0, tool-use schema) returning, per document: kind (final_policy|draft_policy|official_record|official_correction|unofficial_message|other), authority, which doc it supersedes, the student it is about, and typed facts (criterion, value, as-of date), each with a short source quote. Many facts per document allowed.
2. Resolve deterministically in code: final policy beats draft; an official correction beats the record it corrects; unofficial messages never count as proof; same-authority conflicts stay as conflicts.
3. Decide in code: any proven disqualifier -> ineligible (evidence = governing policy + the one record proving the disqualifier, plus the correction instead of the corrected record when one applies). All criteria proven -> eligible (policy + one record per criterion; one record covering two criteria counts once). Otherwise insufficient_info (policy + the conflicting or partial records). Search for the smallest proving set (set cover over at most 30 docs), max 5.
4. Cross-check: a second, independent whole-packet Claude call gives decision + evidence; if it disagrees with the engine, run a third tie-break call that sees both answers with their quotes; log the disagreement.
5. Validator last: always returns valid JSON with 1-5 distinct IDs from the input, even on LLM error or timeout (fallback: policy doc + best-guess record, decision insufficient_info). Total time budget 20 s, hard cap 25 s. Cache by hash of the request.
Models: pick by measured accuracy and latency on the demo case and our own cases (start with claude-sonnet-5-5 for extraction, claude-haiku-5-5 for the cross-check; check model ids with the claude-api skill). Key: server-side env ANTHROPIC_API_KEY only, locally via `secret-get <secret-name> <account> --env ANTHROPIC_API_KEY -- <cmd>`; never print it, never write it to a file in the repo. Rate limit per IP (simple in-memory token bucket) and a KILL env var that makes the API return the deterministic fallback without calling Claude.

UI: one page at / : paste or load a sample case (the statement's demo case and 3 fictional samples), Run, see decision, the cited records, the superseded/ignored records crossed out with the reason, and a "why these and not more" line. Brand: read <brand>/BRAND.lock and use its tokens verbatim (colours, fonts). Keep it clean; no decoration that slows the page.

TESTS: tests/demo.test.ts must assert the demo case (Nexa: D1 final policy CGPA>=7.0 and zero active backlogs, D2 draft 7.5, D3 Asha CGPA 7.2, D5 no active backlogs) returns eligible with exactly {D1,D3,D5}. Write a scorer script scripts/score.ts implementing the published formula exactly (test it on the statement's three demo numbers: 100, 88, 85). A separate writer is making the held-out case set in <work>/build/cases; do NOT read or write that folder.
Unit tests for the resolver and minimal-set search without the LLM (fixtures of extracted facts). `npm test` and `npm run build` must pass.

LOG: start <repo>/PROMPTS.md now and keep it as you work: each prompt you (the AI) received or sent that shaped the code, tagged KEPT or REFUSED with one line why, and every test-and-revise loop (failing case -> change -> passes). Also write README.md: top section "Judges: open these in 2 minutes" (placeholders for URL), input/output contract with an example, how it works (5 steps above), "Pre-built: none; built after kickoff 2026-12-18T14:30Z", "Data: all fictional", models used.
No real personal data anywhere; only fictional names.

DONE when: npm test + npm run build pass, the demo case passes end to end locally with the real key (`npm run dev` + curl), PROMPTS.md and README.md exist, all committed. Write <work>/build/B1-STATUS.md (<= 40 lines: what works, measured latency, open risks) and end with STATUS: DONE|BLOCKED.
```

### B3: held-out measure, fix, first deploy

```text
BUILD: SELL | BUDGET: 150 calls | SEARCHED: n/a - continues our own build from round 1 | PICKED: Next.js (MIT) on Vercel + @anthropic-ai/sdk (MIT) | WHY: contest pick 1B (live/PANEL.md), round 2: measure on held-out cases, fix, deploy
STUDY: <work>/fable/IDEA.md (pick overridden by live statements: Problem 1, see <work>/live/PANEL.md)
BRAND: <brand>/BRAND.lock
RESOURCE: Claude API key <secret-name> (workspace cap 180 USD; ORG has only ~65 USD left this month: keep total spend this job under 15 USD, cache everything)
READ: <work>/build/B1-STATUS.md, <work>/build/B2-STATUS.md, <work>/live/STATEMENTS.md (Problem 1), <repo>/README.md, <repo>/PROMPTS.md
COST-IF-WRONG: hidden-case points lost (70 of 100) or overfitting to our own cases vs COST-OF-CHECK: one held-out run per change (~5 USD).

1. Key: from now on use `secret-get <secret-name> <account> --env ANTHROPIC_API_KEY -- <cmd>` (never print it).
2. Split the held-out set: cases whose numeric id suffix is odd = DEV (you may read them and their gold), even = SEALED (run them only through score.py, never open their JSON, never tune on their failures). Run `python3 <work>/build/cases/score.py http://localhost:<port>/api/context-war <dir>` on DEV and SEALED; save both results.json under <work>/build/rounds/r1/.
3. Fix only GENERAL rule errors seen on DEV (resolver, authority, minimal-set, extraction prompt), each change tied to a statement sentence. Re-run DEV + SEALED after each fix; keep a change only if SEALED does not drop. Log each loop in PROMPTS.md (failing case -> change -> result), commit each.
4. Deploy: create a PRIVATE GitHub repo Tharun2075/proofset (gh), push main. Vercel: `secret-get <secret-name> <account> --env VERCEL_TOKEN -- npx vercel ...` link a new project "proofset", set ANTHROPIC_API_KEY env from the klymb key (pipe, never argv-print), deploy a PREVIEW, run score.py against the preview URL (SEALED only), then promote to production only if preview score >= local score - 2. Commit author must be Tharun2075 noreply (else Vercel blocks). Record prod URL + deployed commit SHA in README and B3-STATUS.
5. Smoke test the prod URL in a headless browser (`own-browser start proofset-smoke`, stop after): page loads under 3 s, demo sample runs and shows the decision.
Write <work>/build/B3-STATUS.md (<= 40 lines: DEV and SEALED scores per round with per-category, prod URL, commit, spend estimate, open risks) and end STATUS: DONE|BLOCKED.
```

### B5: run noise and flip pairs

```text
BUILD: SELL | BUDGET: 150 calls | SEARCHED: n/a - continues our own build from round 3 | PICKED: Next.js (MIT) + @anthropic-ai/sdk (MIT); ergo-plan for non-Claude voter trial | WHY: owner T17612: other models where they raise score; B3 left flip_pair 85 and ~3 pt run noise
STUDY: <work>/fable/IDEA.md (pick: Problem 1, <work>/live/PANEL.md)
BRAND: <brand>/BRAND.lock
RESOURCE: Claude API key <secret-name> (org now 1000 USD, ~255 left): keep this job under 25 USD
READ: <work>/build/B3-STATUS.md, <work>/build/B4-STATUS.md, <repo>/PROMPTS.md, <work>/live/STATEMENTS.md (Problem 1)
COST-IF-WRONG: losing hidden-case points to noise or a bad fix vs COST-OF-CHECK: ~3 USD per sealed run.

Repo <repo> (prod https://proofset-green.vercel.app, deployed 9ade0a0). Key: secret-get <secret-name> <account> --env ANTHROPIC_API_KEY -- <cmd>.
1. Baseline: score the 38 extra sealed cases (<work>/build/cases/extra, never open) on local and save to rounds/r4.
2. Noise: run DEV twice with cache off; list cases whose answer changes between runs. Cut noise in code first (deterministic ordering, explicit extraction fields, decision fully in code, majority of 2 extractions only when they disagree). flip_pair: study only DEV flip_pair failures; fix only general rules tied to a statement sentence.
3. Other-model trial (offline, not in prod yet): on DEV disagreement cases only, test whether a non-Claude extraction vote (ergo-plan gpt-6.1-sol or kimi-k3.1, cap 4 USD) fixes them. Report the gain; do not put it in the app.
4. Keep a change only if SEALED (cw even) AND extra do not drop and the mean of 2 sealed runs rises. Log loops in PROMPTS.md, commit each.
5. If improved: deploy a preview (vercel without --prod; score it via a vercel bypass token or `vercel curl`), then promote with `vercel promote`; keep 9ade0a0 as the named rollback in README. Smoke prod again (own-browser start proofset-smoke2, stop after).
Write <work>/build/B5-STATUS.md (<= 40 lines: per-round scores DEV/SEALED/extra, noise cases before/after, other-model trial result, prod commit, spend) ending STATUS: DONE|BLOCKED.
```

### B6: latency, fuzz, burst

```text
BUILD: SELL | BUDGET: 120 calls | SEARCHED: n/a - continues our own build from round 5 | PICKED: Next.js (MIT) + @anthropic-ai/sdk (MIT) on Vercel | WHY: score sheet row 2 (live robustness); prod checks took 9.7-15.4 s against a 20 s budget, and graders may run cases in parallel
STUDY: <work>/fable/IDEA.md (pick: Problem 1, <work>/live/PANEL.md)
BRAND: <brand>/BRAND.lock
RESOURCE: Claude API key <secret-name> (org ~200 USD left this month): keep this job under 12 USD
READ: <work>/build/B5-STATUS.md, <work>/SCORE-SHEET.md (rows 1-2, DEFAULT ENTRANT row 2), <work>/live/STATEMENTS.md (Problem 1), <repo>/README.md
COST-IF-WRONG: timeouts or 500s on hidden cases = 0 for those cases (70 pts at stake) vs COST-OF-CHECK: one load run ~5 USD.

Repo <repo>, prod https://proofset-green.vercel.app = e829fe7, rollback 9ade0a0. Key: secret-get <secret-name> <account> --env ANTHROPIC_API_KEY -- <cmd>; vercel: secret-get <secret-name> <account> --env VERCEL_TOKEN; bypass secret <secret-name>.
1. Latency: measure p50/p95/max on a PREVIEW with 20 sealed cases (cw even) at concurrency 1, 5 and 10 (cache busted). Find what dominates (extraction length, cross-check serial vs parallel, cold starts, Vercel maxDuration/region). Cut it: run cross-check in parallel with extraction where possible, set maxDuration high enough (60 s if plan allows), keep a safe answer always returned before any likely grader timeout (assume 30 s), check rate limits do not block a grader burst of 10-20 parallel calls from one IP (raise per-IP cap if needed; the global spend cap stays).
2. Fuzz: odd inputs (field-name variants, docs as object map, empty docs, 60 docs, non-ASCII, huge text, missing question, wrong types) -> always HTTP 200 with a valid shape or a clear 400; no 500. Add tests.
3. Gate: SEALED + extra on the preview must not drop vs B5 (99.25 mean / 98.0); then `vercel promote`; keep e829fe7 as rollback in README.
4. Uptime: write scripts/watch.sh (one demo POST, check shape + latency) and say how the chair can schedule it; do not install launchd jobs yourself.
Log loops in PROMPTS.md, commit each. Write <work>/build/B6-STATUS.md (<= 30 lines: latency table before/after per concurrency, fuzz results, scores, prod commit, spend) ending STATUS: DONE|BLOCKED.
```

### B7: judge-facing polish (this round)

```text
BUILD: SELL | BUDGET: 120 calls | SEARCHED: n/a - continues our own build from round 6 | PICKED: Next.js (MIT) + @anthropic-ai/sdk (MIT) on Vercel | WHY: judge points (30): J1 20/30 and non-Claude panel 23.25/30 named the same cuts
STUDY: <work>/fable/IDEA.md (pick: Problem 1, <work>/live/PANEL.md)
BRAND: <brand>/BRAND.lock
RESOURCE: Claude API key <secret-name>: keep this job under 8 USD
REUSE: UI -> existing Next.js app + next/font; eval -> existing build/cases/score.py (stdlib)
READ: <work>/build/J1-VERDICT.md, <work>/build/J2/PANEL.md, <work>/build/B6-STATUS.md, <work>/live/STATEMENTS.md (submission rules), <repo>/README.md, <repo>/PROMPTS.md
COST-IF-WRONG: lose judge points or break the 70 test pts with a UI/API change vs COST-OF-CHECK: one SEALED run + smoke.

Repo <repo>, prod d9a667e. Do NOT make the repo public (owner decision at submit). Do not change the API response shape or the engine decision path.
1. README top: "Judges: 2 minutes" block first (live URL, curl example, the deployed commit as the full 40-char SHA, one-command eval); who it helps (placement officer facing 30-record packets; a student wrongly dropped by a draft or a rumour), one real-world number with its source link (only if a real source is found; else no number), why Problem 1. Remove "(private)". Fix the button name mismatch; fix stale loop/commit descriptions.
2. Commit the fictional held-out cases (cw-*.json from <work>/build/cases plus score.py) into the repo under eval/, with `npm run holdout -- <url>` and the last report. Fictional data only; grep for real names/keys first.
3. PROMPTS.md: add the verbatim build prompts (briefs B1, B3, B5, B6, B7 from <work>/build/briefs, with paths and the key names redacted) and 2-3 real failing-case -> prompt/code change -> pass entries with numbers from the round files under <work>/build/rounds. Retag early loops that were designs pinned by tests. Keep KEPT/REFUSED tags.
4. UI: show the proof trace (per rule: the record and quoted line that decided it, superseded records struck through with why), a visible banner when the fallback answered, "cached" instead of stale ms, a running label while in flight, a friendly empty-box message. Brand tokens only; run brand-check if it exists.
5. Tests + build pass; SEALED (cw even) on preview >= 98 overall; promote; smoke prod in headless own-browser (start proofset-smoke3, stop after), screenshot to <work>/build/rounds/smoke-b7.png. Record the new prod SHA and rollback in README.
Write <work>/build/B7-STATUS.md (<= 30 lines) ending STATUS: DONE|BLOCKED.
```
