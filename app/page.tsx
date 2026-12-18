'use client';
import { useState } from 'react';
import { SAMPLES } from '@/lib/samples';

type Doc = { id: string; text: string };
type Ignored = { id: string; reason: string };
type Trace = {
  source?: string;
  ms?: number;
  errors?: string[];
  trace?: { why?: string; ignored?: Ignored[]; governing?: string[] };
};
type Reply = { decision: string; evidence: string[]; trace?: Trace; error?: string };

const LABEL: Record<string, string> = { eligible: 'Eligible', ineligible: 'Ineligible', insufficient_info: 'Insufficient information' };

function docsOf(text: string): Doc[] {
  try {
    const b = JSON.parse(text);
    const list = b.documents ?? b.docs ?? b.records ?? [];
    return Array.isArray(list) ? list.map((d: Record<string, unknown>, i: number) => ({ id: String(d.id ?? d.doc_id ?? `D${i + 1}`), text: String(d.text ?? d.content ?? '') })) : [];
  } catch {
    return [];
  }
}

export default function Home() {
  const [text, setText] = useState(JSON.stringify(SAMPLES[0].body, null, 2));
  const [busy, setBusy] = useState(false);
  const [reply, setReply] = useState<Reply | null>(null);
  const [err, setErr] = useState('');
  const [ran, setRan] = useState<Doc[]>([]);

  async function run() {
    setBusy(true); setErr(''); setReply(null);
    try {
      const r = await fetch('/api/context-war?trace=1', { method: 'POST', headers: { 'content-type': 'application/json' }, body: text });
      const j = (await r.json()) as Reply;
      if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
      setRan(docsOf(text)); setReply(j);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const cited = new Set(reply?.evidence ?? []);
  const ignored = new Map((reply?.trace?.trace?.ignored ?? []).map((x) => [x.id, x.reason]));
  const notCited = ran.filter((d) => !cited.has(d.id));

  return (
    <main>
      <h1>Proof<span className="mark">Set</span></h1>
      <p className="lede">
        Paste a case packet. ProofSet decides whether the student qualifies, drops drafts and corrected records,
        and cites the smallest set of documents that proves the answer.
      </p>

      <section className="card">
        <div className="row">
          <span className="label">Samples (fictional)</span>
          {SAMPLES.map((s, i) => (
            <button key={i} title={s.name} onClick={() => { setText(JSON.stringify(s.body, null, 2)); setReply(null); }}>
              {s.body.case_id}
            </button>
          ))}
        </div>
        <textarea aria-label="Case JSON" value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} />
        <div className="row">
          <button className="primary" onClick={run} disabled={busy}>{busy ? 'Reading the packet...' : 'Run'}</button>
          <small>POST /api/context-war</small>
        </div>
        {err && <p className="err">{err}</p>}
      </section>

      {reply && (
        <div className="result">
          <section className="card">
            <span className="label">Decision</span>
            <h2 className={`decision ${reply.decision}`}>{LABEL[reply.decision] ?? reply.decision}</h2>
            <small className="mono">evidence {JSON.stringify(reply.evidence)} · {reply.trace?.source} · {reply.trace?.ms ?? '-'} ms</small>
          </section>

          <section className="card">
            <h3>Cited records</h3>
            {ran.filter((d) => cited.has(d.id)).map((d) => (
              <div className="doc cited" key={d.id}><span className="id mono">{d.id}</span><span className="text">{d.text}</span></div>
            ))}
          </section>

          {notCited.length > 0 && (
            <section className="card">
              <h3>Left out</h3>
              {notCited.map((d) => (
                <div className="doc dropped" key={d.id}>
                  <span className="id mono">{d.id}</span>
                  <span><span className="text">{d.text}</span><br />
                    <span className="reason">{ignored.get(d.id) ?? 'Not needed: the cited records already prove the answer.'}</span></span>
                </div>
              ))}
            </section>
          )}

          <section className="why">
            <span className="label">Why these and not more</span>
            <p style={{ margin: '4px 0 0' }}>{reply.trace?.trace?.why ?? 'Fallback answer: the reasoning engine was not available for this run.'}</p>
          </section>
        </div>
      )}
    </main>
  );
}
