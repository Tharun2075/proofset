import { beforeAll, describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { MAX_DOC_CHARS, MAX_PACKET_CHARS, normalizeInput } from '../lib/normalize';

// no key -> the route answers from the no-model fallback, so these run offline and fast
beforeAll(() => {
  delete process.env.ANTHROPIC_API_KEY;
});

const recs = (n: number, text = (i: number) => `Record ${i}: CGPA ${7 + (i % 3) / 10}`) =>
  Array.from({ length: n }, (_, i) => ({ id: `D${i + 1}`, text: text(i + 1) }));

async function post(body: string | object, ip = '10.0.0.1') {
  const { POST } = await import('../app/api/context-war/route');
  const raw = typeof body === 'string' ? body : JSON.stringify(body);
  const res = await POST(new NextRequest('http://x/api/context-war', { method: 'POST', body: raw, headers: { 'x-real-ip': ip } }));
  return { status: res.status, json: await res.json() };
}

function validShape(j: Record<string, unknown>, ids: string[]) {
  expect(['eligible', 'ineligible', 'insufficient_info']).toContain(j.decision);
  const ev = j.evidence as string[];
  expect(Array.isArray(ev)).toBe(true);
  expect(ev.length).toBeGreaterThanOrEqual(1);
  expect(ev.length).toBeLessThanOrEqual(5);
  expect(new Set(ev).size).toBe(ev.length);
  for (const id of ev) expect(ids).toContain(id);
}

const ok: [string, object, string[]][] = [
  ['canonical', { case_id: 'A', question: 'q?', documents: recs(30) }, recs(30).map((d) => d.id)],
  ['camelCase keys', { caseId: 'A', query: 'q?', docs: [{ docId: 'X', content: 'Final policy CGPA 7' }] }, ['X']],
  ['docs as object map', { case_id: 'A', question: 'q', documents: { P1: 'Final policy CGPA 7.0', R1: 'CGPA 7.2' } }, ['P1', 'R1']],
  ['docs as JSON string', { case_id: 'A', question: 'q', documents: JSON.stringify(recs(3)) }, ['D1', 'D2', 'D3']],
  ['plain string docs', { case_id: 'A', question: 'q', documents: ['policy CGPA 7', 'CGPA 8'] }, ['D1', 'D2']],
  ['60 docs', { case_id: 'A', question: 'q', documents: recs(60) }, recs(60).map((d) => d.id)],
  ['non-ASCII', { case_id: 'ü-7', question: 'क्या छात्र पात्र है? 学生', documents: [{ id: 'Д1', text: 'Política final: CGPA ≥ 7.0 🎓' }, { id: '記録2', text: 'CGPA 7.2' }] }, ['Д1', '記録2']],
  ['huge text', { case_id: 'A', question: 'q', documents: [{ id: 'D1', text: 'policy '.repeat(120000) }, { id: 'D2', text: 'CGPA 7.2' }] }, ['D1', 'D2']],
  ['missing question', { case_id: 'A', documents: recs(5) }, recs(5).map((d) => d.id)],
  ['missing case_id', { question: 'q', documents: recs(5) }, recs(5).map((d) => d.id)],
  ['numeric ids and text', { case_id: 7, question: 9, documents: [{ id: 1, text: 2 }, { id: 2, text: { cgpa: 7.2 } }] }, ['1', '2']],
  ['duplicate ids', { case_id: 'A', question: 'q', documents: [{ id: 'D1', text: 'policy' }, { id: 'D1', text: 'dup' }, { id: 'D2', text: 'CGPA 7' }] }, ['D1', 'D2']],
  ['null entries mixed in', { case_id: 'A', question: 'q', documents: [null, { id: 'D2', text: 'CGPA 7' }, 5] }, ['D1', 'D2', 'D3']],
  ['wrong case for keys', { CASE_ID: 'A', QUESTION: 'q', DOCUMENTS: recs(2) }, ['D1', 'D2']],
];

describe('fuzz: odd but usable input -> 200 with a valid answer', () => {
  for (const [name, body, ids] of ok) {
    it(name, async () => {
      const r = await post(body, `ok-${name}`);
      expect(r.status).toBe(200);
      validShape(r.json, ids);
    });
  }
});

const bad: [string, string | object][] = [
  ['empty docs array', { case_id: 'A', question: 'q', documents: [] }],
  ['empty object docs', { case_id: 'A', question: 'q', documents: {} }],
  ['no docs at all', { case_id: 'A', question: 'q' }],
  ['docs is a number', { case_id: 'A', question: 'q', documents: 42 }],
  ['body is an array', [1, 2, 3]],
  ['body is a string', '"hello"'],
  ['body is null', 'null'],
  ['not JSON', '{case_id: A'],
  ['empty body', ''],
];

describe('fuzz: unusable input -> 200 insufficient_info in shape, never 4xx/500', () => {
  for (const [name, body] of bad) {
    it(name, async () => {
      const r = await post(body, `bad-${name}`);
      expect(r.status).toBe(200);
      expect(r.json.decision).toBe('insufficient_info');
      expect(r.json.evidence).toEqual([]);
      expect(typeof r.json.case_id).toBe('string');
    });
  }
});

describe('packet caps', () => {
  it('truncates one huge doc and bounds the whole packet', () => {
    const c = normalizeInput({ documents: [{ id: 'A', text: 'x'.repeat(50000) }, ...recs(199, () => 'y'.repeat(5000))] });
    expect(c.docs[0].text.length).toBeLessThanOrEqual(MAX_DOC_CHARS + 20);
    expect(c.docs.reduce((n, d) => n + d.text.length, 0)).toBeLessThanOrEqual(MAX_PACKET_CHARS + 20 * c.docs.length);
  });
});

describe('grader burst from one IP', () => {
  it('40 parallel calls all get 200 with a valid answer', async () => {
    const rs = await Promise.all(Array.from({ length: 40 }, (_, i) => post({ case_id: `B${i}`, question: 'q', documents: recs(30) }, '10.9.9.9')));
    for (const r of rs) {
      expect(r.status).toBe(200);
      validShape(r.json, recs(30).map((d) => d.id));
    }
  });
});

describe('over the per-IP limit', () => {
  it('still answers 200 in shape (no-model fallback) instead of 429', async () => {
    const rs = await Promise.all(Array.from({ length: 120 }, (_, i) => post({ case_id: `L${i}`, question: 'q', documents: recs(4) }, '10.7.7.7')));
    expect(rs.every((r) => r.status === 200)).toBe(true);
    for (const r of rs) validShape(r.json, recs(4).map((d) => d.id));
  });
});
