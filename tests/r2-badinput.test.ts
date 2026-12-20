import { beforeAll, describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';

// R2-7: the verify endpoint never answers bad input with an error; it always returns 200 and a valid body
beforeAll(() => {
  delete process.env.ANTHROPIC_API_KEY;
});

async function post(raw: string, ip: string) {
  const { POST } = await import('../app/api/context-war/route');
  const res = await POST(new NextRequest('http://x/api/context-war', { method: 'POST', body: raw, headers: { 'x-real-ip': ip } }));
  return { status: res.status, json: await res.json() };
}

describe('R2-7 bad input -> 200 with a valid body', () => {
  it('alias keys (caseId / query / records / doc_id / content) are read', async () => {
    const r = await post(JSON.stringify({ caseId: 'Z-9', query: 'Is she eligible?', records: [{ doc_id: 'K1', content: 'Applicant age 30.' }, { doc_id: 'K2', content: 'Rule: age at most 35.' }] }), '10.3.0.1');
    expect(r.status).toBe(200);
    expect(r.json.case_id).toBe('Z-9');
    expect(['eligible', 'ineligible', 'insufficient_info']).toContain(r.json.decision);
    for (const id of r.json.evidence) expect(['K1', 'K2']).toContain(id);
  });

  it('duplicate doc ids are folded and never cited twice', async () => {
    const r = await post(JSON.stringify({ case_id: 'DUP', question: 'q', documents: [{ id: 'A', text: 'one' }, { id: 'A', text: 'two' }, { id: 'B', text: 'three' }] }), '10.3.0.2');
    expect(r.status).toBe(200);
    expect(new Set(r.json.evidence).size).toBe(r.json.evidence.length);
  });

  it('empty documents keep the case id and answer insufficient_info', async () => {
    const r = await post(JSON.stringify({ caseId: 'EMPTY-1', question: 'q', documents: [] }), '10.3.0.3');
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ caseId: 'EMPTY-1', case_id: 'EMPTY-1', decision: 'insufficient_info', evidence: [] });
  });

  it('broken JSON still answers 200 in shape', async () => {
    const r = await post('{"case_id": "X", documents: [', '10.3.0.4');
    expect(r.status).toBe(200);
    expect(r.json).toEqual({ case_id: '', decision: 'insufficient_info', evidence: [] });
  });
});
