import { describe, expect, it } from 'vitest';
import { decide, MAX_IDS } from '../lib/decide';
import { resolve, type Resolved } from '../lib/resolve';
import type { Criterion, CriterionTrace, ExtractedDoc, Extraction, Fact } from '../lib/types';

// U1R (independent review): edge cases around "cite the policy that states the rule".
// Base final notice P1 (cgpa, backlogs), addenda P2 / P3, records R1..R5.
const doc = (id: string, kind: ExtractedDoc['kind'], supersedes: string[] = []): ExtractedDoc => ({
  id, kind, about_target_student: true, about_target_drive: true, supersedes, supersede_scope: 'full',
});
const crit = (key: string, policy_doc: string, op: Criterion['op'], threshold: number | null): Criterion => ({ key, policy_doc, description: key, op, threshold });
const fact = (doc_id: string, criterion_key: string, v: number | null, text = String(v)): Fact => ({
  doc_id, criterion_key, value_text: text, value_number: v, value_bool: null, status: 'unknown', quote: text,
});
const ids = ['N1', 'P1', 'R1', 'R2', 'R3', 'R4', 'R5', 'P2', 'P3'];
const docs = ids.map((id) => ({ id, text: id }));
const recs = ['R1', 'R2', 'R3', 'R4', 'R5'].map((id) => doc(id, 'official_record'));
const ex = (documents: ExtractedDoc[], criteria: Criterion[], facts: Fact[]): Extraction => ({
  target_student: 'S', target_drive: 'X', documents: [doc('N1', 'other'), ...documents, ...recs], criteria, facts,
});
const run = (e: Extraction) => decide(resolve(e, docs), docs);
const same = (a: string[], b: string[]) => expect([...a].sort()).toEqual([...b].sort());
const P1 = [crit('cgpa', 'P1', 'gte', 7), crit('active_backlogs', 'P1', 'lte', 0)];
const okBase = [fact('R1', 'cgpa', 7.9), fact('R2', 'active_backlogs', 0)];

describe('U1R edge: superseded / withdrawn addendum', () => {
  it('addendum P2 replaced by P3 restating the rule: a failure cites P3, never the dead P2', () => {
    const a = run(ex([doc('P1', 'final_policy'), doc('P2', 'final_policy'), doc('P3', 'final_policy', ['P2'])],
      [...P1, crit('attendance', 'P2', 'gte', 75), crit('attendance', 'P3', 'gte', 80)],
      [...okBase, fact('R3', 'attendance', 78)]));
    expect(a.decision).toBe('ineligible');
    same(a.evidence, ['P3', 'R3']);
    expect(a.ignored.map((i) => i.id)).toContain('P2');
  });
  it('addendum P2 withdrawn by a final P3 with no rule: attendance no longer applies, cite P1 only', () => {
    const a = run(ex([doc('P1', 'final_policy'), doc('P2', 'final_policy'), doc('P3', 'final_policy', ['P2'])],
      [...P1, crit('attendance', 'P2', 'gte', 75)],
      [...okBase, fact('R3', 'attendance', 60)]));
    expect(a.decision).toBe('eligible');
    same(a.evidence, ['P1', 'R1', 'R2']);
  });
});

describe('U1R edge: multiple addenda', () => {
  const pol = [doc('P1', 'final_policy'), doc('P2', 'final_policy'), doc('P3', 'final_policy')];
  const cr = [...P1, crit('attendance', 'P2', 'gte', 75), crit('fee_paid', 'P3', 'gte', 1)];
  it('failure on the second addendum cites that addendum only', () => {
    const a = run(ex(pol, cr, [...okBase, fact('R3', 'attendance', 80), fact('R4', 'fee_paid', 0)]));
    expect(a.decision).toBe('ineligible');
    same(a.evidence, ['P3', 'R4']);
  });
  it('eligible with three policies and four records: cap bites, falls back to P1 + four records', () => {
    const a = run(ex(pol, cr, [...okBase, fact('R3', 'attendance', 80), fact('R4', 'fee_paid', 1)]));
    expect(a.decision).toBe('eligible');
    same(a.evidence, ['P1', 'R1', 'R2', 'R3', 'R4']);
  });
  it('eligible with one record proving all four rules cites all three policies', () => {
    const a = run(ex(pol, cr, [fact('R1', 'cgpa', 7.9), fact('R1', 'active_backlogs', 0), fact('R1', 'attendance', 80), fact('R1', 'fee_paid', 1)]));
    expect(a.decision).toBe('eligible');
    same(a.evidence, ['P1', 'P2', 'P3', 'R1']);
  });
  it('five rules over three policies needing five records: decision eligible lost to the cap exactly as before (insufficient)', () => {
    const cr5 = [...cr, crit('year', 'P1', 'eq', 2027)];
    const a = run(ex(pol, cr5, [...okBase, fact('R3', 'attendance', 80), fact('R4', 'fee_paid', 1), fact('R5', 'year', 2027)]));
    expect(a.decision).toBe('insufficient_info');
    expect(a.evidence.length).toBeLessThanOrEqual(MAX_IDS);
  });
});

describe('U1R edge: addendum with no value / rule in both', () => {
  it('addendum rule with no threshold (to be announced) and no record: insufficient, cites both policies', () => {
    const a = run(ex([doc('P1', 'final_policy'), doc('P2', 'final_policy')], [...P1, crit('attendance', 'P2', 'gte', null)],
      [...okBase, fact('R3', 'attendance', 80)]));
    expect(a.decision).toBe('insufficient_info');
    expect(a.evidence).toContain('P2');
    expect(a.evidence.length).toBeLessThanOrEqual(MAX_IDS);
  });
  it('same rule stated in base and addendum: decision is the same whichever the model lists first', () => {
    const facts = [...okBase.slice(1), fact('R1', 'cgpa', 6.5)];
    const pols = [doc('P1', 'final_policy'), doc('P2', 'final_policy')];
    const a = run(ex(pols, [...P1, crit('cgpa', 'P2', 'gte', 7)], facts));
    const b = run(ex(pols, [crit('cgpa', 'P2', 'gte', 7), ...P1], facts));
    expect(a.decision).toBe('ineligible');
    expect(b.decision).toBe('ineligible');
    same(a.evidence, ['P1', 'R1']);
    same(b.evidence, ['P2', 'R1']); // cites whichever copy survives de-duplication (follows criteria order)
  });
});

describe('U1R edge: odd input never throws and stays in the cap', () => {
  const cases: [string, Extraction][] = [
    ['criterion on a policy id not in the packet', ex([doc('P1', 'final_policy')], [...P1, crit('x', 'P9', 'gte', 1)], okBase)],
    ['criterion with empty policy_doc', ex([doc('P1', 'final_policy')], [...P1, crit('x', '', 'gte', 1)], okBase)],
    ['drafts only (policy unproven), criteria on two drafts', ex([doc('P1', 'draft_policy'), doc('P2', 'draft_policy')],
      [...P1, crit('attendance', 'P2', 'gte', 75)], [...okBase, fact('R3', 'attendance', 50)])],
    ['addendum superseding itself and the base', ex([doc('P1', 'final_policy'), doc('P2', 'final_policy', ['P2', 'P1'])],
      [...P1, crit('attendance', 'P2', 'gte', 75)], [...okBase, fact('R3', 'attendance', 80)])],
    ['no criteria at all', ex([doc('P1', 'final_policy'), doc('P2', 'final_policy')], [], okBase)],
    ['conflicts on two rules in two policies', ex([doc('P1', 'final_policy'), doc('P2', 'final_policy')], [...P1, crit('attendance', 'P2', 'gte', 75)],
      [fact('R1', 'cgpa', 7.9), fact('R2', 'cgpa', 6), fact('R3', 'active_backlogs', 0), fact('R3', 'attendance', 80), fact('R4', 'attendance', 70), fact('R5', 'active_backlogs', 2)])],
  ];
  for (const [name, e] of cases) {
    it(name, () => {
      const a = run(e);
      expect(['eligible', 'ineligible', 'insufficient_info']).toContain(a.decision);
      expect(a.evidence.length).toBeLessThanOrEqual(MAX_IDS);
      expect(new Set(a.evidence).size).toBe(a.evidence.length);
    });
  }
  it('drafts only: evidence is the first draft as before (rulesOf ignored when unproven)', () => {
    const a = run(cases[2][1]);
    expect(a.decision).toBe('insufficient_info');
    expect(a.evidence[0]).toBe('P1');
    expect(a.evidence).not.toContain('P2');
  });
  it('hand-built Resolved: trace whose policy is the only rule and not the main policy, all met', () => {
    const r: Resolved = {
      policies: ['P1', 'P2'], policyUnproven: false, gaps: {}, ignored: [], restoredBy: {},
      criteria: [crit('attendance', 'P2', 'gte', 75)],
      facts: [{ ...fact('R3', 'attendance', 80), status: 'meets' }],
    };
    const a = decide(r, docs);
    expect(a.decision).toBe('eligible');
    same(a.evidence, ['P2', 'R3']);
    expect((a.criteria as CriterionTrace[])[0].policy_doc).toBe('P2');
  });
});
