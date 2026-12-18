/** Runs every sample against a running server and prints decision, evidence, score and latency. */
import { SAMPLES } from '../lib/samples';
import { score } from './score';

const url = process.argv[2] || 'http://localhost:3000/api/context-war';
const reps = Number(process.argv[3] || 1);

(async () => {
  let total = 0, n = 0;
  const lat: number[] = [];
  for (let r = 0; r < reps; r++) {
    for (const s of SAMPLES) {
      const body = { ...s.body, case_id: `${s.body.case_id}-r${r}` }; // new id per rep defeats the cache
      const t = Date.now();
      const res = await fetch(`${url}?trace=1`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      const ms = Date.now() - t;
      const j = await res.json();
      const pts = score(j, { decision: s.expected.decision, evidenceSets: [s.expected.evidence] }, s.body.documents.map((d) => d.id));
      total += pts; n++; lat.push(ms);
      console.log(JSON.stringify({ case: body.case_id, status: res.status, decision: j.decision, evidence: j.evidence, pts: Math.round(pts * 10) / 10, ms, source: j.trace?.source, errors: j.trace?.errors }));
    }
  }
  lat.sort((a, b) => a - b);
  console.log(JSON.stringify({ mean_pts: Math.round((total / n) * 10) / 10, n, p50_ms: lat[Math.floor(n / 2)], max_ms: lat[n - 1] }));
})();
