# ProofSet

## Judges: 2 minutes

- **Live:** https://proofset-green.vercel.app/ : the **Demo: Nexa / Asha (draft + rumour)** sample is already loaded, press **Run**. You get the decision, the proof trace (each rule, the record and the quoted line that decided it), the cited records, and the records set aside, struck through with the reason.
- **curl:**
  ```bash
  curl -s https://proofset-green.vercel.app/api/context-war -H 'content-type: application/json' -d '{"case_id":"DEMO-1","question":"Is Asha eligible for the Nexa drive?","documents":[{"id":"D1","text":"Nexa final policy: CGPA at least 7.0 and zero active backlogs."},{"id":"D2","text":"DRAFT Nexa policy: CGPA at least 7.5."},{"id":"D3","text":"Registrar transcript: Asha CGPA 7.2."},{"id":"D4","text":"Chat: someone said Asha has a backlog."},{"id":"D5","text":"Exam cell: Asha has no active backlogs."}]}'
  # -> {"case_id":"DEMO-1","decision":"eligible","evidence":["D1","D3","D5"]}
  ```
- **Deployed commit:** `55b7446d5f330a0c7e0a09a01104bcc1535910f8` (Vercel production, 2026-12-20; `/api/health` shows it live). It adds waiver handling to the extraction prompt over `cdc26e3` (a granted official waiver overrides the record for the waived rule and is cited), plus `tests/c12-waiver.test.ts`; all 91 local cases still score 100.
- **After close (2026-12-20, logging only):** the live commit moved from `55b7446` to `af1708c`, which only adds request/answer capture to the runtime logs (`lib/capture.ts`, written after the response is sent) for post-contest review; answers are unchanged (14/14 public cases plus the demo matched `55b7446`), so `git diff 55b7446..af1708c -- lib app/api` shows logging code only.
- **Latency (measured):** p50 about 10.5 s and p95 about 15.8 s over 222 live calls (max 20.1 s), well under the 30 s per-request limit. Each call makes two model calls in parallel.
- **Main vs deployed:** `main` may carry docs-only commits after the deployed commit `55b7446`; the engine code is identical (`git diff --stat 55b7446..HEAD -- lib app/api` is empty).
- **Live commit check:** https://proofset-green.vercel.app/api/health returns `{"ok":true,"commit":"<40-char SHA>","deployment":...,"built_at":...}` with no model call.
- **Paste records:** on the page, the **Paste records** tab takes a question and one record per line (`D1: text`), so you do not need to write JSON.
- **One-command eval** (91 fictional held-out cases, stdlib Python, ~15 min): `npm run holdout -- https://proofset-green.vercel.app/api/context-war`. Last report: `eval/reports/` (`last-sealed.json`: SEALED 100.0 on 41 cases, run on the preview of `6e3eecc`, whose engine code is identical to the deployed commit).
- **API docs:** the `/docs` page on the live site (contract, example, decision rules in plain words, limits). On the main page, **Run all samples** results download as CSV or JSON.
- **Source:** https://github.com/Tharun2075/proofset . How it was built, with the verbatim prompts and the failing cases we fixed: [PROMPTS.md](PROMPTS.md).

## Results on held-out cases

All cases are fictional and AI-written, scored with the contest formula (decision 40 + evidence 60). "Read" sets were opened while tuning; "sealed" sets were only scored. **The first-contact column is the honest number**: it is what the app scored the first time it met a set it had never seen.

| Set | Cases | Written by | Read while tuning? | First contact | After fixes (loop) |
|---|---|---|---|---|---|
| cw DEV | 50 | an AI case-writer by rule script (B2) | yes | 99.4 | 100.0 (loop 17) |
| cw SEALED | 41 | same | no | 98.8 | 100.0 (loop 17) |
| extra | 38 | kimi-k3.1, gpt-6.1-sol | no | 97.2 | 99.47 (loop 17) |
| fresh FDEV | 24 | deepseek-v4-pro, gpt-6.1-sol | yes | 92.5 | 100.0 (loop 15) |
| fresh FSEAL | 27 | same | no (one case's engine labels seen in loop 17) | 98.9 | 99.56 (loop 17) |
| fresh2 G2SEAL | 19 | kimi-k3.1, glm-5, gpt-6.1-sol | no | 100.0 | 100.0 (loop 17) |
| fresh3 H3SEAL | 15 | kimi-k3.1, gpt-6.1-sol | no | 89.5 | 99.2 (loop 17) |

**Numbers in one file.** Every figure in the tables and intervals below is recomputed by `python3 scripts/numbers.py` from `eval/reports/*.json` and the `eval/` case folders into [numbers.json](numbers.json) (stdlib, no network; `--check` exits 1 if the file is stale).

![ProofSet on the live site: the demo case returns Eligible with D1, D3, D5 and a proof trace per rule](docs/screenshot.png)

### Baselines (no model)

Three trivial answerers, scored by the same formula, show what the app adds. Rerun with `python3 scripts/baselines.py` (stdlib, no network; the cw sets are in `eval/cases`, the other sets are not in this repo).

| Set | Cases | Always insufficient_info, policy record only | Always eligible, policy + records naming the student (max 5) | Always eligible, first 5 records | ProofSet, first contact |
|---|---|---|---|---|---|
| cw DEV | 50 | 9.8 | 38.4 | 27.9 | 99.4 |
| cw SEALED | 41 | 11.7 | 26.8 | 15.7 | 98.8 |
| extra | 38 | 38.4 | 48.6 | 22.7 | 97.2 |
| fresh FDEV | 24 | 39.4 | 45.3 | 23.8 | 92.5 |
| fresh FSEAL | 27 | 45.6 | 47.2 | 21.2 | 98.9 |
| fresh2 G2SEAL | 19 | 28.6 | 54.2 | 33.8 | 100.0 |
| fresh3 H3SEAL | 15 | 41.3 | 38.5 | 20.0 | 89.5 |

First-contact scores are the ones to trust; every number here is on AI-written fictional cases, not on the hidden contest cases. Loop numbers point to [PROMPTS.md](PROMPTS.md).

### Rates with 95% intervals (first contact)

The score columns above are means. These are counts out of the same first-contact runs, with the Wilson 95% interval in brackets. They are generated, not typed: `python3 scripts/intervals.py --md` reads `eval/reports/first-contact.json` (per-case results kept from the runs; made once by `scripts/collect_first_contact.py`). "Decision right" ignores evidence; "full marks" needs the right decision and the exact accepted evidence set. Small sets give wide intervals: H3SEAL has 15 cases, so 10/15 could be anywhere from 42% to 85%.

| Set | Cases | Decision right | Full marks (100) |
|---|---|---|---|
| cw DEV | 50 | 50/50 = 100.0% [92.9, 100.0] | 49/50 = 98.0% [89.5, 99.6] |
| cw SEALED | 41 | 40/41 = 97.6% [87.4, 99.6] | 40/41 = 97.6% [87.4, 99.6] |
| extra | 38 | 38/38 = 100.0% [90.8, 100.0] | 34/38 = 89.5% [75.9, 95.8] |
| fresh FDEV | 24 | 22/24 = 91.7% [74.2, 97.7] | 19/24 = 79.2% [59.5, 90.8] |
| fresh FSEAL | 27 | 27/27 = 100.0% [87.5, 100.0] | 26/27 = 96.3% [81.7, 99.3] |
| fresh2 G2SEAL | 19 | 19/19 = 100.0% [83.2, 100.0] | 19/19 = 100.0% [83.2, 100.0] |
| fresh3 H3SEAL | 15 | 15/15 = 100.0% [79.6, 100.0] | 10/15 = 66.7% [41.7, 84.8] |
| All sets | 214 | 211/214 = 98.6% [96.0, 99.5] | 197/214 = 92.1% [87.6, 95.0] |

**Odd-format stress set** (`eval/odd/`, 20 fictional cases written with their expected answers before any run): CSV/TSV exports (4), JSON inside text (3), OCR-damaged text (4), one record about several students (3), a student message posing as an official correction (3), mixed date and number formats (3). Production, cache off, 2 runs: 100.0 on all 20 both times, 0 invalid, p50 10.7 s. One author wrote cases and answers, so treat it as a robustness check, not a benchmark.

## How the prompts changed (short version)

17 test-and-revise loops, each kept only if the sealed sets did not drop. Three changes that mattered, all in [PROMPTS.md](PROMPTS.md) with case ids and scores:

- **Models read, code decides.** Early prompts asked a model for the answer; the final one only extracts quoted facts, and authority rules and the minimal evidence set run in code.
- **Fix the cause, not the symptom.** A tightened cross-check rule (loop 10) lifted DEV but dropped SEALED from 98.8 to 95.9, so it was reverted. The real fault was a slow extraction; leaner fields and a longer window (loop 11) fixed it with no SEALED loss.
- **Reverts were automatic.** Loops 10 and 16 were rolled back by the gate, not by hand.

See PROMPTS.md for the three failing cases (F1 to F3), the refused prompts and the verbatim build prompts.

## Architecture

```mermaid
flowchart LR
  A[Packet: question + records] --> B[1 Extract<br/>model reads, quotes facts]
  B --> C[2 Rules in code<br/>final beats draft,<br/>correction beats original,<br/>message never counts]
  C --> D[3 Decide + minimal<br/>set cover, max 5 IDs]
  A --> X[Independent cross-check model]
  D --> E{Agree?}
  X --> E
  E -- yes --> V[Validate IDs]
  E -- no --> T[Tie-break call] --> V
  V --> R[Answer: decision + evidence]
  B -. error or 23 s budget .-> F[Deterministic fallback]
  X -. error or 23 s budget .-> F
  F --> V
```

Models only read; code decides. Every answer passes the same validator, including the fallback.

## Who it helps, and why Problem 1

- **The placement officer** who has to clear a 30-record packet per student before a drive closes: drafts, re-issued transcripts, corrections and forwarded chat messages all look alike in a folder. ProofSet answers with the few records that settle it, so the officer checks 2-4 documents, not 30.
- **The student wrongly dropped** because someone read the draft cut-off instead of the final one, or believed a WhatsApp rumour about a backlog. ProofSet never counts a message as proof, and shows which record it set aside and why, so the student can point at it.
- **Scale:** India had about 4.33 crore students in higher education in 2021-22 (All India Survey on Higher Education 2021-22, Ministry of Education: [PIB release](https://pib.gov.in/PressReleasePage.aspx?PRID=1999713)). Campus drives screen many of them on rules like these.
- **Why Problem 1:** its answer is checkable. Every decision rests on a short, quoted set of records, and the rules (final beats draft, correction beats original, a message is never proof) can be written in code, so the model only reads and the code decides. Problems 2 and 3 reward judgment calls and long plans that are harder to prove correct to a judge.

ProofSet answers "is this student eligible?" from a packet of messy records and cites the **smallest set of documents that proves the answer**. Built for Problem 1, Context War.

## Deploy record

- Production: https://proofset-green.vercel.app = commit `55b7446d5f330a0c7e0a09a01104bcc1535910f8` (M2 engine from `6e3eecc` plus the waiver rule; tab icon and share picture; API contract unchanged).
- Rollback: previous production is commit `1759c01dc5ef4b2b3e421b6e320880ac10d9fcfc` (deployment `proofset-6g29398ai`); restore with `vercel rollback proofset-6g29398ai-tharuns-projects-6df271c6.vercel.app`.

## Contract

`POST /api/context-war` with JSON:

```json
{
  "case_id": "DEMO-1",
  "question": "Is Asha eligible for the Nexa drive?",
  "documents": [
    {"id": "D1", "text": "Nexa final policy: CGPA at least 7.0 and zero active backlogs."},
    {"id": "D2", "text": "DRAFT Nexa policy: CGPA at least 7.5."},
    {"id": "D3", "text": "Registrar transcript: Asha CGPA 7.2."},
    {"id": "D4", "text": "Chat: someone said Asha has a backlog."},
    {"id": "D5", "text": "Exam cell: Asha has no active backlogs."}
  ]
}
```

Answer:

```json
{"case_id": "DEMO-1", "decision": "eligible", "evidence": ["D1", "D3", "D5"]}
```

- `decision` is `eligible`, `ineligible` or `insufficient_info`. `evidence` holds 1 to 5 distinct document IDs taken from the input.
- Many input shapes are accepted (`caseId`, `case`, `docs`, `records`, `content`, `body`, documents as an object map, and so on). The case-ID key is echoed back exactly as sent, and also as `case_id`.
- `?trace=1` adds the reasoning trace. `GET` returns a usage note. CORS is open.

## How it decides: 5 steps

1. **Extract** (one model call, schema output): classify each document (final policy, draft, official record, official correction, message, other), list every criterion, and list every stated fact with its exact quote. The model does not decide anything.
2. **Resolve authority** (code): a final policy beats a draft, and an official correction replaces the values it corrects. A message never counts. Every status is recomputed against the final policy threshold.
3. **Decide** (code): one proven disqualifier means `ineligible`. Otherwise all criteria proven means `eligible`. Otherwise (missing or equal-authority conflict) the answer is `insufficient_info`. Evidence is the minimal set cover: the fewest documents that prove the decision, at most 5.
4. **Cross-check** (an independent second model decides on its own): if it agrees, done. If not, a logged tie-break call picks between the two answers.
5. **Validate** last: IDs must be distinct, known and 1 to 5 in number. On any failure or timeout, a deterministic fallback answers. The engine budget is 23 s, and the route answers by 25 s after the request arrives.

Also: a cache keyed on a hash of the request, a per-IP token bucket plus a global token bucket, a 1 MB body cap, and a `KILL=1` env switch (the deterministic fallback only, no model calls).

## Models

- Extraction: `claude-sonnet-5-5`
- Cross-check: `claude-haiku-5-5`
- Tie-break: `claude-sonnet-5-5`

Override with `PROOFSET_EXTRACT_MODEL`, `PROOFSET_CROSS_MODEL` and `PROOFSET_TIEBREAK_MODEL`.

Measured on the 4 samples (round 1): all at 100 points, p50 6.2 s, max 8.3 s; a Haiku extractor gave the same answers with p50 7.7 s, so Sonnet stays. On 20 held-out cases with no cache (round 6): p50 about 11 s, max 21 s at 1-20 parallel requests, all 200.

## Pre-built

Pre-built: none; all code in this repo was written after kickoff 2026-12-18T14:30Z. Open-source libraries used as-is (licences unchanged): Next.js, React, @anthropic-ai/sdk, zod (see package.json).

## Data

Data: all fictional. Every name, company and record in the samples and tests is invented.

## Home-made parts, and the replacement we rejected

| Part | File | Rejected replacement | Why |
|---|---|---|---|
| Authority resolver | `lib/resolve.ts` | Let the model apply the rules | Rules in code give the same result every time and are unit-tested |
| Minimal set cover (exact search, at most 5 IDs) | `lib/decide.ts` | A set-cover / ILP library (e.g. javascript-lp-solver) | Fewer than 30 documents and at most 5 picks; a short exact search in the same file is enough and has no dependency |
| Input normalizer | `lib/normalize.ts` | A strict zod schema alone | The contract must accept many key names and shapes; zod still validates model output |
| Token-bucket rate limit | `lib/guard.ts` | Upstash Ratelimit / Vercel Firewall | Both need an extra account or a paid tier; an in-memory bucket per instance is enough for a contest endpoint |
| Response cache (Map with recency order) | `lib/guard.ts` | lru-cache | Needs only get/set with bounded size; 15 lines |
| Score script | `scripts/score.ts` | none exists | It is the contest formula, pinned by tests |
| Live sample runner | `scripts/live.ts` | none needed | It is 25 lines of fetch |
| Held-out runner | `eval/score.py` | promptfoo / an eval framework | One formula and one POST per case; stdlib Python, so a judge needs nothing installed |

## Run locally

```bash
npm install
npm test            # unit tests, no model calls
npm run build
ANTHROPIC_API_KEY=... npm run dev
npx tsx scripts/live.ts http://localhost:3000/api/context-war
npm run holdout -- http://localhost:3000/api/context-war            # all 91 held-out cases
npm run holdout -- http://localhost:3000/api/context-war eval/cases/sealed   # SEALED only (even ids)
```

The key lives only in the server environment (`ANTHROPIC_API_KEY`), never in the repo or the browser.

## Timing, load and uptime

- The route may run up to 60 s (`maxDuration`), but it always answers by 25 s after the request arrives: if the models are still busy, it returns the no-model best guess in the same shape.
- Extraction and the independent cross-check run in parallel; only a disagreement adds a third (tie-break) call.
- One IP may fire 80 cases at once (then 120 per minute); a global bucket caps total spend. Over a limit the answer is still HTTP 200 in shape (no-model best guess, header `x-proofset-limited: 1`), never a 429.
- Odd input never gives a 500: a readable packet gets 200, an unreadable one a 400 with a plain error (`tests/fuzz.test.ts`).
- Uptime check: `scripts/watch.sh [base-url] [max-ms]` sends one demo case and prints one OK/FAIL line (exit 0/1).

## Known limits

- Latency is the main cost: about 10 s per answer, because two model calls run per case (p50 10.5 s, p95 15.8 s, max 20.1 s on 222 calls). It fits the 30 s limit, but it is slower than a rule-only answer.
- If the model calls fail or time out, the answer falls back to the no-model path. On a case that needs the models' reading of messy text, that fallback usually answers `insufficient_info` instead of the right decision. It is valid in shape but can be wrong.
- All test data is fictional and written in English by us and our tools (no real student data). Other languages, scanned documents and layouts we have not seen are untested, and we have not seen the organisers' hidden cases.
- The rate limits are kept in memory per server instance. Behind several instances they are approximate. The client IP comes from `x-real-ip`, which Vercel sets; on another host without a trusted proxy it can be spoofed. The global bucket still caps total spend.
- The models do not take a temperature setting. Repeatability comes from deciding in code plus the cache.
