'use client';
import { useEffect, useRef, useState } from 'react';
import { SAMPLES } from '@/lib/samples';
import { parseRecords } from './records';

type Doc = { id: string; text: string };
type Ignored = { id: string; reason: string };
type Quote = { doc_id: string; quote: string; status: string };
type Crit = { key: string; description: string; policy_doc: string; state: string; meets: string[]; fails: string[]; quotes: Quote[] };
type Trace = {
  source?: string;
  ms?: number;
  errors?: string[];
  trace?: { why?: string; ignored?: Ignored[]; governing?: string[]; criteria?: Crit[] };
};
type Reply = { decision: string; evidence: string[]; explanation?: string; trace?: Trace; cached?: boolean; error?: string };
type Row = { id: string; state: 'wait' | 'run' | 'done' | 'error'; decision?: string; evidence?: string[]; secs?: number; msg?: string };

/** Download the Run-all table as a file (CSV or JSON), built in the browser from what is on screen. */
function download(name: string, mime: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: mime }));
  const a = document.createElement('a');
  a.href = url; a.download = name; a.click();
  URL.revokeObjectURL(url);
}
const csvCell = (v: string | number | boolean) => `"${String(v).replace(/"/g, '""')}"`;
function exportRows(rows: Row[], kind: 'csv' | 'json') {
  const out = rows.map((r, i) => {
    const s = SAMPLES[i];
    const match = r.state === 'done' ? r.decision === s.expected.decision && sameSet(r.evidence ?? [], s.expected.evidence) : null;
    return { case_id: r.id, sample: SAMPLE_LABEL[r.id] ?? r.id, expected_decision: s.expected.decision, expected_evidence: s.expected.evidence, got_decision: r.decision ?? null, got_evidence: r.evidence ?? [], match, state: r.state, seconds: r.secs ?? null, error: r.msg ?? null };
  });
  if (kind === 'json') return download('proofset-samples.json', 'application/json', JSON.stringify(out, null, 2) + '\n');
  const head = ['case_id', 'sample', 'expected_decision', 'expected_evidence', 'got_decision', 'got_evidence', 'match', 'state', 'seconds', 'error'];
  const lines = out.map((o) => [o.case_id, o.sample, o.expected_decision, o.expected_evidence.join(' '), o.got_decision ?? '', o.got_evidence.join(' '), o.match ?? '', o.state, o.seconds ?? '', o.error ?? ''].map(csvCell).join(','));
  download('proofset-samples.csv', 'text/csv', [head.join(','), ...lines].join('\r\n') + '\r\n');
}

/** The one client call to the API (used by Run and Run all samples). */
async function callApi(payload: string): Promise<Reply> {
  const r = await fetch('/api/context-war?trace=1', { method: 'POST', headers: { 'content-type': 'application/json' }, body: payload, signal: AbortSignal.timeout(35_000) });
  const j = (await r.json().catch(() => ({ error: `HTTP ${r.status}` }))) as Reply;
  if (!r.ok) throw new Error(j.error ? `The server could not read this packet: ${j.error}.` : `HTTP ${r.status}`);
  return j;
}

const sameSet = (a: string[], b: string[]) => a.length === b.length && [...a].sort().join('|') === [...b].sort().join('|');

const LABEL: Record<string, string> = { eligible: 'Eligible', ineligible: 'Ineligible', insufficient_info: 'Insufficient information' };
const STATE: Record<string, string> = { met: 'Met', failed: 'Fails', conflict: 'Conflict', missing: 'No proof' };
const NO_MODEL = new Set(['fallback', 'kill', 'rate-limited']);
const SOURCE: Record<string, string> = {
  'engine+agree': 'Rule engine, confirmed by a second model',
  engine: 'Rule engine',
  cross: "Second model's answer",
  'tiebreak:engine': 'Models disagreed; referee sided with the rule engine',
  'tiebreak:cross': 'Models disagreed; referee sided with the second model',
  fallback: 'No-model fallback',
  kill: 'No-model fallback',
  'rate-limited': 'No-model fallback (busy)',
};
const SAMPLE_LABEL: Record<string, string> = {
  'DEMO-NEXA-ASHA': 'Demo: Nexa / Asha (draft + rumour)',
  'SAMPLE-ORBIX-RAVI': 'Orbix / Ravi (correction, ineligible)',
  'SAMPLE-LUMEN-MEERA': 'Lumen / Meera (conflict, insufficient)',
  'SAMPLE-ZENTRO-KABIR': 'Zentro / Kabir (draft trap, other student)',
};
const STEPS = [
  'A model reads every record and quotes the facts it finds.',
  'Code applies the rules: final beats draft, a correction beats the original, a message never counts.',
  'A second model checks the answer; the smallest set of records that proves it is cited.',
];
const REPO = 'https://github.com/Tharun2075/proofset';

/** Plain words for the engine's why-line: "1 record(s)" -> "1 record", snake_case keys -> the criterion text. */
function plainWhy(why: string, criteria: Crit[]): string {
  let out = why.replace(/(\d+) record\(s\)/g, (_m, n: string) => `${n} ${n === '1' ? 'record' : 'records'}`);
  for (const c of criteria) {
    if (!c.description || !/^[a-z][a-z0-9_]{2,}$/.test(c.key)) continue;
    out = out.replace(new RegExp(`\\b${c.key}\\b`, 'g'), () => c.description);
  }
  return out;
}

function docsOf(text: string): Doc[] {
  try {
    const b = JSON.parse(text);
    const list = b.documents ?? b.docs ?? b.records ?? [];
    return Array.isArray(list) ? list.map((d: Record<string, unknown>, i: number) => ({ id: String(d.id ?? d.doc_id ?? `D${i + 1}`), text: String(d.text ?? d.content ?? '') })) : [];
  } catch {
    return [];
  }
}

function questionOf(text: string): string {
  try { const b = JSON.parse(text); return typeof b.question === 'string' ? b.question : ''; } catch { return ''; }
}

function sourceNote(src?: string): string | null {
  if (!src) return null;
  if (NO_MODEL.has(src)) return null;
  if (src === 'cross' || src === 'tiebreak:cross') return 'The independent cross-check model gave this answer (it won the tie-break or the reader had no answer). The trace below is the reader’s view of the records.';
  if (src === 'tiebreak:engine') return 'The two models disagreed; a third call sided with the rule engine shown below.';
  return null;
}

export default function Home() {
  const [text, setText] = useState(JSON.stringify(SAMPLES[0].body, null, 2));
  const [busy, setBusy] = useState(false);
  const [started, setStarted] = useState(0);
  const [tick, setTick] = useState(0);
  const [reply, setReply] = useState<Reply | null>(null);
  const [err, setErr] = useState('');
  const [ran, setRan] = useState<Doc[]>([]);
  const [mode, setMode] = useState<'json' | 'paste'>('json');
  const [question, setQuestion] = useState(SAMPLES[0].body.question);
  const [records, setRecords] = useState(SAMPLES[0].body.documents.map((d) => `${d.id}: ${d.text}`).join('\n'));
  const [errAt, setErrAt] = useState('');
  const [picked, setPicked] = useState(SAMPLES[0].body.case_id);
  const [rows, setRows] = useState<Row[]>([]);
  const [batch, setBatch] = useState(false);
  const headRef = useRef<HTMLHeadingElement>(null);
  const batchLock = useRef(false);

  function loadSample(body: (typeof SAMPLES)[number]['body']) {
    setText(JSON.stringify(body, null, 2));
    setQuestion(body.question);
    setRecords(body.documents.map((d) => `${d.id}: ${d.text}`).join('\n'));
    setPicked(body.case_id);
    setReply(null); setErr('');
  }

  // Land on the answer: scroll the verdict into view and move focus to it.
  useEffect(() => {
    if (!reply) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    headRef.current?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
    headRef.current?.focus({ preventScroll: true });
  }, [reply]);

  useEffect(() => {
    if (!busy) return;
    const t = setInterval(() => setTick(Date.now()), 500);
    return () => clearInterval(t);
  }, [busy]);

  async function run() {
    setErr(''); setReply(null);
    // Validation errors below belong to the field being run; server errors belong to no field.
    setErrAt(mode === 'json' ? 'json' : question.trim() ? 'recs' : 'q');
    let payload = text;
    if (mode === 'paste') {
      const docs = parseRecords(records);
      if (!question.trim()) { setErr('Type the question first, for example: Is Asha eligible for the Nexa drive?'); return; }
      if (docs.length === 0) { setErr('No records yet. Paste one record per line, like "D1: Nexa final policy: CGPA at least 7.0."'); return; }
      const ids = docs.map((d) => d.id);
      if (new Set(ids).size !== ids.length) { setErr('Two records have the same ID. Give each record its own ID (D1, D2, ...).'); return; }
      payload = JSON.stringify({ case_id: 'PASTED-1', question: question.trim(), documents: docs });
    }
    if (!payload.trim()) { setErr('The box is empty. Paste a case packet as JSON, or pick a sample above.'); return; }
    try { JSON.parse(payload); } catch {
      setErr('That is not valid JSON yet. Check the quotes and commas, or pick a sample above to start from.'); return;
    }
    if (docsOf(payload).length === 0) {
      setErr('No records found. The packet needs a "documents" list of {"id", "text"} items.'); return;
    }
    setBusy(true); setStarted(Date.now()); setTick(Date.now());
    try {
      const j = await callApi(payload);
      setRan(docsOf(payload)); setReply(j);
    } catch (e) {
      setErrAt(''); setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function runAll() {
    if (batchLock.current || batch || busy) return;
    batchLock.current = true;
    try {
    setBatch(true); setErr(''); setReply(null);
    setRows(SAMPLES.map((s) => ({ id: s.body.case_id, state: 'wait' })));
    const patch = (i: number, r: Partial<Row>) => setRows((all) => all.map((x, k) => (k === i ? { ...x, ...r } : x)));
    for (let i = 0; i < SAMPLES.length; i++) {
      patch(i, { state: 'run' });
      const t0 = Date.now();
      try {
        const j = await callApi(JSON.stringify(SAMPLES[i].body));
        patch(i, { state: 'done', decision: j.decision, evidence: j.evidence, secs: (Date.now() - t0) / 1000 });
      } catch (e) {
        const m = (e as Error).name === 'TimeoutError' ? 'no answer in 35 s' : (e as Error).message;
        patch(i, { state: 'error', msg: m, secs: (Date.now() - t0) / 1000 });
      }
    }
    } finally {
      batchLock.current = false;
      setBatch(false);
    }
  }

  const cited = new Set(reply?.evidence ?? []);
  const t = reply?.trace;
  const src = t?.source;
  const noModel = !!src && NO_MODEL.has(src);
  const ignoredList = t?.trace?.ignored ?? [];
  const ignored = new Map(ignoredList.map((x) => [x.id, x.reason]));
  const criteria = t?.trace?.criteria ?? [];
  const governing = t?.trace?.governing ?? [];
  const textOf = new Map(ran.map((d) => [d.id, d.text]));
  const notNeeded = ran.filter((d) => !cited.has(d.id) && !ignored.has(d.id));
  const elapsed = busy ? Math.max(0, Math.round((tick - started) / 1000)) : 0;
  const note = sourceNote(src);

  const errField = err ? errAt : '';
  const invalid = (f: string) => (errField === f ? { 'aria-invalid': true as const, 'aria-describedby': 'run-err' } : {});
  const errors = rows.filter((r) => r.state === 'error').length;
  const matches = rows.filter((r, i) => r.state === 'done' && r.decision === SAMPLES[i].expected.decision && sameSet(r.evidence ?? [], SAMPLES[i].expected.evidence)).length;
  const finished = rows.length > 0 && !batch;
  const doneCount = rows.filter((r) => r.state === 'done' || r.state === 'error').length;
  const live = batch ? `Running sample ${Math.min(doneCount + 1, SAMPLES.length)} of ${SAMPLES.length}` : finished ? `All samples run: ${matches} of ${SAMPLES.length} match the expected answer.${errors ? ` ${errors} could not run.` : ''}` : busy ? 'Running' : reply ? `Decision: ${LABEL[reply.decision] ?? reply.decision}` : '';

  return (
    <main>
      <h1>Proof<span className="mark">Set</span></h1>
      <p className="lede">
        Paste a case packet. ProofSet decides whether the student qualifies, drops drafts and corrected records,
        and cites the smallest set of documents that proves the answer.
      </p>

      <p className="docs-link"><a href="/docs">API docs: request, response, rules and limits</a></p>

      <section aria-label="How it decides" className="how">
        <span className="label">How it decides</span>
        <ol className="steps">
          {STEPS.map((step, i) => (
            <li key={i}>
              <span className="step-n" aria-hidden="true">{i + 1}</span>
              <span>{step}</span>
            </li>
          ))}
        </ol>
      </section>

      <section className="card">
        <span className="label" id="samples-label">Samples (fictional)</span>
        <div className="samples" role="group" aria-labelledby="samples-label">
          {SAMPLES.map((s, i) => (
            <button key={i} className="sample" title={s.name} aria-pressed={picked === s.body.case_id} onClick={() => loadSample(s.body)}>
              {SAMPLE_LABEL[s.body.case_id] ?? s.body.case_id}
            </button>
          ))}
        </div>
        <div className="row batch-row">
          <button className="secondary" onClick={runAll} disabled={busy || batch}>{batch ? `Running samples… ${Math.min(doneCount + 1, SAMPLES.length)} of ${SAMPLES.length}` : 'Run all samples'}</button>
          <small>Runs the 4 samples one after another and compares each with its expected answer (about 10 s each).</small>
        </div>
        <div className="tabs" role="tablist" aria-label="Input format">
          {(['json', 'paste'] as const).map((m) => (
            <button key={m} className="tab" role="tab" aria-selected={mode === m} onClick={() => {
              if (m === 'paste' && mode === 'json' && docsOf(text).length) {
                setQuestion(questionOf(text)); setRecords(docsOf(text).map((d) => `${d.id}: ${d.text}`).join('\n'));
              }
              setMode(m); setErr('');
            }}>
              {m === 'paste' ? 'Paste records' : 'JSON'}
            </button>
          ))}
        </div>
        {mode === 'json' ? (
          <textarea aria-label="Case JSON" value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} {...invalid('json')}
            placeholder='{"case_id": "C-1", "question": "Is ... eligible for ...?", "documents": [{"id": "D1", "text": "..."}]}' />
        ) : (
          <>
            <label className="label field-label" htmlFor="q">Question</label>
            <input id="q" className="field" value={question} onChange={(e) => setQuestion(e.target.value)} {...invalid('q')}
              placeholder="Is Asha eligible for the Nexa drive?" />
            <label className="label field-label" htmlFor="recs">Records</label>
            <textarea id="recs" className="recs" value={records} onChange={(e) => setRecords(e.target.value)} spellCheck={false} {...invalid('recs')}
              placeholder={'D1: Nexa final policy: CGPA at least 7.0 and zero active backlogs.\nD2: Registrar transcript: Asha CGPA 7.2.'} />
            <small className="help">One record per line, starting with its ID, like &ldquo;D1: text&rdquo;. Without IDs, leave a blank line between records and they are numbered D1, D2, ...</small>
          </>
        )}
        <div className="row">
          <button className="primary" onClick={run} disabled={busy || batch}>{busy ? `Running… ${elapsed} s` : 'Run'}</button>
          <small>{busy ? 'Reading the packet, applying the rules, cross-checking (usually 5-15 s)' : 'Uses fictional records. Takes 5-15 s.'}</small>
        </div>
        {err && (
          <p id="run-err" className="err" role="alert">
            <svg className="ico err-ico" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
              <circle cx="8" cy="8" r="6.5" /><path d="M8 4.5v4.2M8 11.2v.3" />
            </svg>
            <span>{err}</span>
          </p>
        )}
      </section>

      {rows.length > 0 && (
        <section className="card batch" aria-labelledby="batch-h">
          <h2 id="batch-h" className="sub">All samples vs expected</h2>
          <p className="reason batch-sum">
            {batch ? `Running sample ${Math.min(doneCount + 1, SAMPLES.length)} of ${SAMPLES.length}…` : `${matches} of ${SAMPLES.length} match the expected answer.${errors ? ` ${errors} could not run.` : ''}`}
          </p>
          <div className="table-wrap" role="region" aria-label="All samples vs expected, scrollable table" tabIndex={0}>
            <table className="results">
              <caption className="sr-only">Each built-in sample, its expected decision and cited records, what the API returned, whether they match, and seconds taken</caption>
              <thead>
                <tr><th scope="col">Sample</th><th scope="col">Expected</th><th scope="col">Got</th><th scope="col">Match</th><th scope="col">Seconds</th></tr>
              </thead>
              <tbody>
                {rows.map((r, i) => {
                  const s = SAMPLES[i];
                  const ok = r.state === 'done' && r.decision === s.expected.decision && sameSet(r.evidence ?? [], s.expected.evidence);
                  return (
                    <tr key={r.id}>
                      <th scope="row">{SAMPLE_LABEL[r.id] ?? r.id}</th>
                      <td>{LABEL[s.expected.decision]}<span className="ids"> {s.expected.evidence.join(', ')}</span></td>
                      <td>
                        {r.state === 'done' ? <>{LABEL[r.decision ?? ''] ?? r.decision}<span className="ids"> {(r.evidence ?? []).join(', ') || 'none'}</span></>
                          : r.state === 'error' ? <span className="reason">Error: {r.msg}</span>
                          : <span className="reason">{r.state === 'run' ? 'Running…' : 'Waiting'}</span>}
                      </td>
                      <td>
                        {r.state === 'error'
                          ? <span className="mtick no">{'\u26A0 Error'}</span>
                          : r.state === 'done'
                          ? <span className={`mtick ${ok ? 'yes' : 'no'}`}>{ok ? '\u2713 Match' : '\u2717 Differs'}</span>
                          : <span className="reason">&ndash;</span>}
                      </td>
                      <td className="num">{r.secs != null ? r.secs.toFixed(1) : <span className="reason">&ndash;</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="export-row">
            <button className="secondary" onClick={() => exportRows(rows, 'csv')} disabled={batch}>Download CSV</button>
            <button className="secondary" onClick={() => exportRows(rows, 'json')} disabled={batch}>Download JSON</button>
          </div>
        </section>
      )}

      <p className="sr-only" aria-live="polite">{live}</p>

      {busy && (
        <section className="card pending" aria-busy="true">
          <h3>Working on it: {elapsed} s</h3>
          <ol className="pending-steps">
            {STEPS.map((step, i) => {
              const now = elapsed < 4 ? 0 : elapsed < 8 ? 1 : 2;
              const state = i < now ? 'done' : i === now ? 'now' : 'next';
              return (
                <li key={i} aria-current={state === 'now' ? 'step' : undefined}
                  style={state === 'now' ? { color: 'var(--ink)', fontWeight: 600 } : undefined}>
                  {step}{state === 'done' ? ' (done)' : state === 'now' ? ' (now)' : ''}
                </li>
              );
            })}
          </ol>
          <p className="meta">Usually 5-15 s.</p>
        </section>
      )}

      {reply && (
        <div className="result">
          {noModel && (
            <div className="banner" role="status">
              <svg className="ico warn-ico" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
                <circle cx="8" cy="8" r="6.5" /><path d="M8 4.5v4.2M8 11.2v.3" />
              </svg>
              <span>
                <strong>Fallback answer.</strong>{' '}
                {src === 'rate-limited'
                  ? 'Too many requests right now, so the no-model fallback answered. Try again in a few seconds.'
                  : 'The models did not answer in time, so a simple no-model rule answered. It is in the right shape but less reliable, and there is no proof trace.'}
              </span>
            </div>
          )}

          <section className={`card verdict ${reply.decision}`}>
            <span className="verdict-mark" aria-hidden="true">
              <svg viewBox="0 0 48 48" width="48" height="48">
                {reply.decision === 'eligible' && <path d="M14 25l7 7 13-15" />}
                {reply.decision === 'ineligible' && <path d="M16 16l16 16M32 16L16 32" />}
                {reply.decision !== 'eligible' && reply.decision !== 'ineligible' && (
                  <path d="M18 18.5a6 6 0 1 1 8.4 5.5c-1.6.7-2.4 1.8-2.4 3.5v1.5M24 34v.5" />
                )}
              </svg>
            </span>
            <div className="verdict-body">
              <h2 ref={headRef} tabIndex={-1} className={`decision ${reply.decision}`}>{LABEL[reply.decision] ?? reply.decision}</h2>
              <p className="proved">
                <span className="proved-label">Proved by</span>
                {reply.evidence.length
                  ? reply.evidence.map((id) => <span key={id} className="id mono pill">{id}</span>)
                  : <span className="reason">No record proves it</span>}
              </p>
              <p className="meta">
                {src && <span>{SOURCE[src] ?? src}</span>}
                <span>{reply.cached ? 'Cached answer' : t?.ms != null ? `${(t.ms / 1000).toFixed(1)} s` : ''}</span>
              </p>
              {note && <p className="note">{note}</p>}
              <details className="raw">
                <summary>API answer</summary>
                <pre className="mono">{JSON.stringify({ decision: reply.decision, evidence: reply.evidence })}</pre>
              </details>
            </div>
          </section>

          {reply.explanation && (
            <section className="why plain">
              <span className="label">In plain words</span>
              <p>{reply.explanation}</p>
            </section>
          )}

          {criteria.length > 0 && (
            <section className="card">
              <h3>Proof trace</h3>
              <p className="reason rules">
                Rules from {governing.length ? governing.map((g) => <span key={g} className="id mono pill">{g}</span>) : 'the final policy'}
                {governing[0] && textOf.get(governing[0]) ? <> &ldquo;{textOf.get(governing[0])}&rdquo;</> : null}
              </p>
              {criteria.map((c) => (
                <div className="crit" key={c.key}>
                  <div className="crit-head">
                    <span>{c.description || c.key}</span>
                    <span className={`state ${c.state}`}>{STATE[c.state] ?? c.state}</span>
                  </div>
                  {c.quotes.length === 0 && <div className="reason">No official record about this student states it.</div>}
                  {c.quotes.map((q, i) => (
                    <div className={`quote ${cited.has(q.doc_id) ? 'decides' : ''}`} key={`${q.doc_id}-${i}`}>
                      <span className="id mono">{q.doc_id}</span>
                      <span>&ldquo;{q.quote}&rdquo; <span className="reason">· {q.status}{cited.has(q.doc_id) ? ' · cited' : ''}</span></span>
                    </div>
                  ))}
                </div>
              ))}
            </section>
          )}

          <section className="card">
            <h3>Cited records</h3>
            {ran.filter((d) => cited.has(d.id)).map((d) => (
              <div className="doc cited" key={d.id}><span className="id mono">{d.id}</span><span className="text">{d.text}</span></div>
            ))}
          </section>

          {ignoredList.length > 0 && (
            <section className="card quiet">
              <h3>Set aside</h3>
              {ignoredList.map((x) => (
                <div className="doc dropped" key={x.id}>
                  <span className="id mono">{x.id}</span>
                  <span><span className="text">{textOf.get(x.id) ?? ''}</span><br />
                    <span className="reason">Why: {x.reason}</span></span>
                </div>
              ))}
            </section>
          )}

          {notNeeded.length > 0 && (
            <section className="card quiet">
              <h3>Not needed</h3>
              {notNeeded.map((d) => (
                <div className="doc spare" key={d.id}>
                  <span className="id mono">{d.id}</span>
                  <span><span className="text">{d.text}</span><br />
                    <span className="reason">{noModel ? 'Not cited by the fallback rule.' : 'Not needed: the cited records already prove the answer.'}</span></span>
                </div>
              ))}
            </section>
          )}

          <section className="why">
            <span className="label">Why these and not more</span>
            <p>{t?.trace?.why ? plainWhy(t.trace.why, criteria) : (noModel ? 'Fallback answer: the reasoning engine was not available for this run.' : 'The cross-check model answered; the rule engine had no full reading of this packet.')}</p>
          </section>
        </div>
      )}

      <footer className="foot">
        <a href={REPO}>Source (GitHub repo)</a>
        <a href={`${REPO}/blob/main/PROMPTS.md`}>How it was built (PROMPTS.md)</a>
        <a href="/docs">API docs</a>
        <span>API: <span className="mono">POST /api/context-war</span></span>
      </footer>
    </main>
  );
}
