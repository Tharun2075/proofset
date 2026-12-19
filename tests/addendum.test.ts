import { describe, expect, it } from 'vitest';
import { decide } from '../lib/decide';
import { resolve } from '../lib/resolve';
import type { Criterion, ExtractedDoc, Extraction, Fact } from '../lib/types';

// Synthetic packet: a base final notice (P1: CGPA, backlogs) and a final addendum (P2: attendance) that adds a rule.
// Statement: "Choose the smallest set of records that proves your answer" -> cite the policy that states the rule used.
const doc = (id: string, kind: ExtractedDoc['kind']): ExtractedDoc => ({
  id, kind, about_target_student: true, about_target_drive: true, supersedes: [], supersede_scope: 'full',
});
const crit = (key: string, policy_doc: string, op: Criterion['op'], threshold: number): Criterion => ({ key, policy_doc, description: key, op, threshold });
const fact = (doc_id: string, criterion_key: string, v: number): Fact => ({
  doc_id, criterion_key, value_text: String(v), value_number: v, value_bool: null, status: 'unknown', quote: String(v),
});
const ids = ['N1', 'P1', 'R1', 'R2', 'R3', 'R4', 'R5', 'P2'];
const docs = ids.map((id) => ({ id, text: id }));
const base = (facts: Fact[], extra: Criterion[] = []): Extraction => ({
  target_student: 'S', target_drive: 'X',
  documents: [doc('N1', 'other'), doc('P1', 'final_policy'), doc('R1', 'official_record'), doc('R2', 'official_record'), doc('R3', 'official_record'),
    doc('R4', 'official_record'), doc('R5', 'official_record'), doc('P2', 'final_policy')],
  criteria: [crit('cgpa', 'P1', 'gte', 7), crit('active_backlogs', 'P1', 'lte', 0), crit('attendance', 'P2', 'gte', 75), ...extra],
  facts,
});
const run = (ex: Extraction) => decide(resolve(ex, docs), docs);
const same = (a: string[], b: string[]) => expect([...a].sort()).toEqual([...b].sort());

describe('cite the policy that states the rule (addendum adds a rule)', () => {
  it('a failed addendum rule cites the addendum, not the base notice', () => {
    const a = run(base([fact('R1', 'cgpa', 7.9), fact('R2', 'active_backlogs', 0), fact('R3', 'attendance', 71)]));
    expect(a.decision).toBe('ineligible');
    same(a.evidence, ['P2', 'R3']);
  });
  it('a failed base rule still cites the base notice', () => {
    const a = run(base([fact('R1', 'cgpa', 6.1), fact('R2', 'active_backlogs', 0), fact('R3', 'attendance', 80)]));
    expect(a.decision).toBe('ineligible');
    same(a.evidence, ['P1', 'R1']);
  });
  it('eligible cites both policies and one record per rule', () => {
    const a = run(base([fact('R1', 'cgpa', 7.9), fact('R2', 'active_backlogs', 0), fact('R3', 'attendance', 80)]));
    expect(a.decision).toBe('eligible');
    same(a.evidence, ['P1', 'P2', 'R1', 'R2', 'R3']);
  });
  it('a missing addendum value cites both policies and the records proving the other rules', () => {
    const a = run(base([fact('R1', 'cgpa', 7.9), fact('R2', 'active_backlogs', 0)]));
    expect(a.decision).toBe('insufficient_info');
    same(a.evidence, ['P1', 'P2', 'R1', 'R2']);
  });
  it('a conflict on an addendum rule cites the addendum and the two records', () => {
    const a = run(base([fact('R1', 'cgpa', 7.9), fact('R2', 'active_backlogs', 0), fact('R3', 'attendance', 80), fact('R4', 'attendance', 70)]));
    expect(a.decision).toBe('insufficient_info');
    same(a.evidence, ['P2', 'R3', 'R4']);
  });
  it('never loses an eligible decision to the five-id cap: falls back to the main policy alone', () => {
    const ex = base([fact('R1', 'cgpa', 7.9), fact('R2', 'active_backlogs', 0), fact('R3', 'attendance', 80), fact('R4', 'year', 2027)],
      [crit('year', 'P1', 'eq', 2027)]);
    const a = run(ex);
    expect(a.decision).toBe('eligible');
    expect(a.evidence).toHaveLength(5);
    same(a.evidence, ['P1', 'R1', 'R2', 'R3', 'R4']);
  });
  it('one policy only: unchanged (policy plus records)', () => {
    const ex = base([fact('R1', 'cgpa', 7.9), fact('R2', 'active_backlogs', 0)]);
    ex.criteria = ex.criteria.filter((c) => c.policy_doc === 'P1');
    ex.documents = ex.documents.filter((d) => d.id !== 'P2');
    const a = run(ex);
    expect(a.decision).toBe('eligible');
    same(a.evidence, ['P1', 'R1', 'R2']);
  });
});
