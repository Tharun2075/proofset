import { describe, expect, it } from 'vitest';
import { InputError, normalizeInput } from '../lib/normalize';
import { fallbackAnswer, validateAnswer } from '../lib/validate';
import { takeToken } from '../lib/guard';

const docs = [
  { id: 'D1', text: 'Final policy: CGPA at least 7.0' },
  { id: 'D2', text: 'Grade record: CGPA 7.2' },
];

describe('normalizeInput', () => {
  it('accepts snake case', () => {
    const c = normalizeInput({ case_id: 'X1', question: 'q?', documents: docs });
    expect(c.caseId).toBe('X1');
    expect(c.caseKey).toBe('case_id');
    expect(c.docs.map((d) => d.id)).toEqual(['D1', 'D2']);
  });
  it('accepts camel case, alt names and content field', () => {
    const c = normalizeInput({ caseId: 7, query: 'q', docs: [{ doc_id: 'A', content: 'x' }] });
    expect(c.caseId).toBe('7');
    expect(c.caseKey).toBe('caseId');
    expect(c.question).toBe('q');
    expect(c.docs).toEqual([{ id: 'A', text: 'x' }]);
  });
  it('accepts an id -> text map and a JSON string', () => {
    expect(normalizeInput({ id: 'c', prompt: 'q', documents: { D1: 'a', D2: 'b' } }).docs.map((d) => d.id)).toEqual(['D1', 'D2']);
    expect(normalizeInput({ case_id: 'c', documents: JSON.stringify(docs) }).docs.length).toBe(2);
  });
  it('drops duplicate ids and numbers missing ones', () => {
    const c = normalizeInput({ case_id: 'c', documents: [{ id: 'D1', text: 'a' }, { id: 'D1', text: 'b' }, { text: 'c' }] });
    expect(c.docs.map((d) => d.id)).toEqual(['D1', 'D3']);
  });
  it('rejects a body with no documents', () => {
    expect(() => normalizeInput({ case_id: 'c' })).toThrow(InputError);
    expect(() => normalizeInput('nope')).toThrow(InputError);
  });
});

describe('validator', () => {
  it('removes duplicates, unknown ids and caps at five', () => {
    const many = Array.from({ length: 7 }, (_, i) => ({ id: `D${i + 1}`, text: 't' }));
    const { answer } = validateAnswer({ decision: 'eligible', evidence: ['D1', 'D1', 'D9', 'D2', 'D3', 'D4', 'D5', 'D6'] }, many);
    expect(answer.evidence).toEqual(['D1', 'D2', 'D3', 'D4', 'D5']);
  });
  it('illegal decision -> insufficient_info; empty evidence -> fallback ids', () => {
    const { answer, repaired } = validateAnswer({ decision: 'yes' as never, evidence: [] }, docs);
    expect(repaired).toBe(true);
    expect(answer.decision).toBe('insufficient_info');
    expect(answer.evidence.length).toBeGreaterThan(0);
  });
  it('fallback always gives a valid answer', () => {
    const a = fallbackAnswer(docs);
    expect(a.evidence).toContain('D1');
    expect(new Set(a.evidence).size).toBe(a.evidence.length);
  });
});

describe('rate limit', () => {
  it('bucket empties and refills', () => {
    const t = 1_000_000;
    let ok = 0;
    for (let i = 0; i < 100; i++) if (takeToken('9.9.9.9', t)) ok++;
    expect(ok).toBe(80);
    expect(takeToken('9.9.9.9', t + 60_000)).toBe(true);
  });
});
