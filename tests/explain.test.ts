import { describe, expect, it, vi } from 'vitest';
import { decide } from '../lib/decide';
import { explain } from '../lib/explain';
import { resolve } from '../lib/resolve';
import { SAMPLES } from '../lib/samples';
import { DEMO_EX, LUMEN_EX, ORBIX_EX, ZENTRO_EX } from './fixtures';

const trace = (i: number, ex: Parameters<typeof resolve>[0]) => decide(resolve(ex, SAMPLES[i].body.documents), SAMPLES[i].body.documents);

describe('explain (built from the trace, no model)', () => {
  it('demo: names the rule source, each met criterion with its record, and what was set aside', () => {
    const s = explain('engine+agree', trace(0, DEMO_EX));
    expect(s).toContain('the final policy D1');
    expect(s).toMatch(/CGPA at least 7\.0 is met \(D3\)/);
    expect(explain('engine', { ...trace(0, DEMO_EX), criteria: [{ ...trace(0, DEMO_EX).criteria[0], description: 'Minimum CGPA of 7.0' }] })).toContain('minimum CGPA of 7.0 is met');
    expect(s).toMatch(/zero active backlogs is met \(D5\)/);
    expect(s).toContain('Set aside:');
    expect(s).toContain('D2 (');
    expect(s).toContain('D4 (');
    expect(s.split(/(?<=\.)\s/).length).toBeLessThanOrEqual(2);
  });
  it('a failed criterion says not met with the proving record', () => {
    expect(explain('engine', trace(1, ORBIX_EX))).toMatch(/is not met \(D3\)/);
  });
  it('a conflict names both sides', () => {
    expect(explain('engine', trace(2, LUMEN_EX))).toMatch(/in conflict \(D3 say met, D4 say not met\)/);
  });
  it('a missing criterion says no record proves it', () => {
    const t = trace(0, DEMO_EX);
    t.criteria[1] = { ...t.criteria[1], state: 'missing', meets: [], fails: [] };
    expect(explain('engine', t)).toMatch(/no record proves zero active backlogs/);
  });
  it('caps the set-aside list and counts the rest', () => {
    const t = trace(3, ZENTRO_EX);
    t.ignored = ['D1', 'D4', 'D5', 'D6', 'D7'].map((id) => ({ id, reason: 'not about this student.' }));
    const s = explain('engine', t);
    expect(s).toContain('and 2 more');
    expect(s).not.toContain('D7');
    expect(s).not.toContain('..');
  });
  it('is honest when the second model answered or there is no trace', () => {
    expect(explain('cross', trace(0, DEMO_EX))).toMatch(/second model/);
    expect(explain('fallback', undefined)).toMatch(/No rule trace/);
  });
});

describe('POST /api/context-war response shape', () => {
  async function post(url: string) {
    vi.resetModules();
    vi.stubEnv('ANTHROPIC_API_KEY', '');
    vi.stubEnv('KILL', '1');
    vi.stubEnv('PROOFSET_NO_CACHE', '1');
    const { POST } = await import('../app/api/context-war/route');
    const { NextRequest } = await import('next/server');
    const req = new NextRequest(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(SAMPLES[0].body) });
    return (await POST(req)).json();
  }
  it('default answer has exactly the 3 keys {case_id, decision, evidence}', async () => {
    const j = await post('http://localhost/api/context-war');
    expect(Object.keys(j).sort()).toEqual(['case_id', 'decision', 'evidence']);
  });
  it('?trace=1 adds explanation and trace only', async () => {
    const j = await post('http://localhost/api/context-war?trace=1');
    expect(Object.keys(j).sort()).toEqual(['case_id', 'decision', 'evidence', 'explanation', 'trace']);
    expect(typeof j.explanation).toBe('string');
  });
});
