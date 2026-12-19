'use client';
import { useEffect, useState } from 'react';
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
type Reply = { decision: string; evidence: string[]; trace?: Trace; cached?: boolean; error?: string };

const LABEL: Record<string, string> = { eligible: 'Eligible', ineligible: 'Ineligible', insufficient_info: 'Insufficient information' };
const STATE: Record<string, string> = { met: 'met', failed: 'fails', conflict: 'conflict', missing: 'no proof' };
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

  function loadSample(body: (typeof SAMPLES)[number]['body']) {
    setText(JSON.stringify(body, null, 2));
    setQuestion(body.question);
    setRecords(body.documents.map((d) => `${d.id}: ${d.text}`).join('\n'));
    setReply(null); setErr('');
  }

  useEffect(() => {
    if (!busy) return;
    const t = setInterval(() => setTick(Date.now()), 500);
    return () => clearInterval(t);
  }, [busy]);

  async function run() {
    setErr(''); setReply(null);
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
      const r = await fetch('/api/context-war?trace=1', { method: 'POST', headers: { 'content-type': 'application/json' }, body: payload });
      const j = (await r.json().catch(() => ({ error: `HTTP ${r.status}` }))) as Reply;
      if (!r.ok) throw new Error(j.error ? `The server could not read this packet: ${j.error}.` : `HTTP ${r.status}`);
      setRan(docsOf(payload)); setReply(j);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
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

  return (
    <main>
      <h1>Proof<span className="mark">Set</span></h1>
      <p className="lede">
        Paste a case packet. ProofSet decides whether the student qualifies, drops drafts and corrected records,
        and cites the smallest set of documents that proves the answer.
      </p>

      <section aria-label="How it decides" style={{ margin: '0 0 24px' }}>
        <span className="label">How it decides</span>
        <ol style={{ listStyle: 'none', padding: 0, margin: '8px 0 0', display: 'grid', gap: 8, gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }}>
          {STEPS.map((step, i) => (
            <li key={i} className="reason" style={{ background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 8, padding: '8px 12px', color: 'var(--ink)' }}>
              <span className="id mono">{i + 1}</span> {step}
            </li>
          ))}
        </ol>
      </section>

      <section className="card">
        <div className="row">
          <span className="label">Samples (fictional)</span>
          {SAMPLES.map((s, i) => (
            <button key={i} title={s.name} onClick={() => loadSample(s.body)}>
              {SAMPLE_LABEL[s.body.case_id] ?? s.body.case_id}
            </button>
          ))}
        </div>
        <div className="row" role="tablist" aria-label="Input format" style={{ marginTop: 12 }}>
          {(['json', 'paste'] as const).map((m) => (
            <button key={m} role="tab" aria-selected={mode === m} onClick={() => {
              if (m === 'paste' && mode === 'json' && docsOf(text).length) {
                setQuestion(questionOf(text)); setRecords(docsOf(text).map((d) => `${d.id}: ${d.text}`).join('\n'));
              }
              setMode(m); setErr('');
            }}
              style={mode === m ? { borderColor: 'var(--accent)', background: 'var(--tint)', fontWeight: 600 } : undefined}>
              {m === 'paste' ? 'Paste records' : 'JSON'}
            </button>
          ))}
        </div>
        {mode === 'json' ? (
          <textarea aria-label="Case JSON" value={text} onChange={(e) => setText(e.target.value)} spellCheck={false}
            placeholder='{"case_id": "C-1", "question": "Is ... eligible for ...?", "documents": [{"id": "D1", "text": "..."}]}' />
        ) : (
          <>
            <label className="label" htmlFor="q" style={{ display: 'block', marginTop: 12 }}>Question</label>
            <input id="q" value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="Is Asha eligible for the Nexa drive?"
              style={{ width: '100%', boxSizing: 'border-box', font: 'inherit', padding: '8px 12px', borderRadius: 8, border: '1px solid var(--line)', background: 'var(--bg)', color: 'var(--ink)', marginTop: 4 }} />
            <label className="label" htmlFor="recs" style={{ display: 'block', marginTop: 12 }}>Records</label>
            <textarea id="recs" value={records} onChange={(e) => setRecords(e.target.value)} spellCheck={false} style={{ marginTop: 4 }}
              placeholder={'D1: Nexa final policy: CGPA at least 7.0 and zero active backlogs.\nD2: Registrar transcript: Asha CGPA 7.2.'} />
            <small style={{ display: 'block', marginBottom: 12 }}>One record per line, starting with its ID, like &ldquo;D1: text&rdquo;. Without IDs, leave a blank line between records and they are numbered D1, D2, ...</small>
          </>
        )}
        <div className="row">
          <button className="primary" onClick={run} disabled={busy}>{busy ? `Running… ${elapsed} s` : 'Run'}</button>
          <small aria-live="polite">{busy ? 'Reading the packet, applying the rules, cross-checking (usually 5-15 s)' : 'POST /api/context-war'}</small>
        </div>
        {err && <p className="err" role="alert">{err}</p>}
      </section>

      {reply && (
        <div className="result">
          {noModel && (
            <div className="banner" role="status">
              <strong>Fallback answer.</strong>{' '}
              {src === 'rate-limited'
                ? 'Too many requests right now, so the no-model fallback answered. Try again in a few seconds.'
                : 'The models did not answer in time, so a simple no-model rule answered. It is in the right shape but less reliable, and there is no proof trace.'}
            </div>
          )}

          <section className="card">
            <span className="label">Decision</span>
            <h2 className={`decision ${reply.decision}`}>{LABEL[reply.decision] ?? reply.decision}</h2>
            <small className="mono">
              evidence {JSON.stringify(reply.evidence)} · {src ? SOURCE[src] ?? src : '-'} · {reply.cached ? 'cached' : t?.ms != null ? `${t.ms} ms` : '-'}
            </small>
            {note && <p className="note">{note}</p>}
          </section>

          {criteria.length > 0 && (
            <section className="card">
              <h3>Proof trace</h3>
              <p className="reason" style={{ margin: '4px 0 8px' }}>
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
            <section className="card">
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
            <section className="card">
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
            <p style={{ margin: '4px 0 0' }}>{t?.trace?.why ? plainWhy(t.trace.why, criteria) : (noModel ? 'Fallback answer: the reasoning engine was not available for this run.' : 'The cross-check model answered; the rule engine had no full reading of this packet.')}</p>
          </section>
        </div>
      )}

      <footer className="reason" style={{ marginTop: 40, paddingTop: 16, borderTop: '1px solid var(--line)' }}>
        <a href={REPO} style={{ color: 'var(--accent)' }}>Source</a>
        {' · '}
        <a href={`${REPO}/blob/main/PROMPTS.md`} style={{ color: 'var(--accent)' }}>How it was built (PROMPTS.md)</a>
        {' · '}
        API: <span className="mono">POST /api/context-war</span>
      </footer>
    </main>
  );
}
