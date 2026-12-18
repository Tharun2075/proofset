import { describe, expect, it } from 'vitest';
import { decide } from '../lib/decide';
import { resolve, unitMismatch } from '../lib/resolve';
import type { Criterion, Extraction, Fact } from '../lib/types';
import F from './chains.fixtures.json';

// Real extractions (claude-sonnet-5-5) from three fictional fresh DEV cases, frozen as fixtures.
const run = (k: keyof typeof F) => {
  const c = F[k] as unknown as { docs: { id: string; text: string }[]; ex: Extraction; want: { decision: string; accepted_evidence_sets: string[][] } };
  return { a: decide(resolve(c.ex, c.docs), c.docs), want: c.want };
};
const same = (a: string[], b: string[]) => expect([...a].sort()).toEqual([...b].sort());

describe('correction chains (statement: "An official correction replaces the earlier record")', () => {
  it('a correction of a correction replaces both earlier values (f-sb-01)', () => {
    const { a, want } = run('f-sb-01');
    expect(a.decision).toBe(want.decision);
    same(a.evidence, want.accepted_evidence_sets[0]);
  });
  it('a correction that partly replaces another correction ends the conflict (f-sa-01)', () => {
    const { a, want } = run('f-sa-01');
    expect(a.decision).toBe(want.decision);
    same(a.evidence, want.accepted_evidence_sets[0]);
  });
  it('a withdrawn correction restores the original record, and the withdrawal is cited (f-db-07)', () => {
    const { a, want } = run('f-db-07');
    expect(a.decision).toBe(want.decision);
    same(a.evidence, want.accepted_evidence_sets[0]);
  });
});

describe('unit guard', () => {
  const crit = (threshold: number, key: string): Criterion => ({ key, policy_doc: 'D1', description: key, op: 'gte', threshold });
  const fact = (v: number, text: string): Fact => ({ doc_id: 'D3', criterion_key: 'x', value_text: text, value_number: v, value_bool: null, status: 'unknown', quote: text });
  it('a CGPA is not read against a percentage rule, nor a percentage against a CGPA rule', () => {
    expect(unitMismatch(fact(7.4, 'CGPA 7.4 out of 10'), crit(75, 'aggregate_percentage'))).toBe(true);
    expect(unitMismatch(fact(70.1, '70.1%'), crit(7, 'cgpa'))).toBe(true);
  });
  it('same-scale values and non-score criteria pass', () => {
    expect(unitMismatch(fact(74, '74.0%'), crit(75, 'aggregate_percentage'))).toBe(false);
    expect(unitMismatch(fact(7.2, 'CGPA 7.2'), crit(7, 'cgpa'))).toBe(false);
    expect(unitMismatch(fact(12, '12 backlogs'), crit(2, 'active_backlogs'))).toBe(false);
  });
});
