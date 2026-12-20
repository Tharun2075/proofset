import { describe, expect, it } from 'vitest';
import * as XR from '../lib/resolve';
import * as XD from '../lib/decide';
import type { Extraction, ExtractedDoc, Fact } from '../lib/types';

// V2 independent break tests (copied 2026-12-20; base 7ba941e answers written in as literals) for x1 fix 1 (dated corrections) and fix 3 (evidence companions).
const doc = (id: string, kind: ExtractedDoc['kind'], supersedes: string[] = [], student = true): ExtractedDoc =>
  ({ id, kind, about_target_student: student, about_target_drive: true, supersedes, supersede_scope: 'partial' });
const fact = (doc_id: string, key: string, v: number | null, b: boolean | null = null): Fact =>
  ({ doc_id, criterion_key: key, value_text: String(v ?? b), value_number: v, value_bool: b, status: 'unknown', quote: '' });
const P = { id: 'D7', text: 'FINAL policy: CGPA at least 7.5 and no active backlogs.' };
const crit = [
  { key: 'cgpa', policy_doc: 'D7', description: 'CGPA', op: 'gte' as const, threshold: 7.5 },
  { key: 'no_active_backlogs', policy_doc: 'D7', description: 'no active backlogs', op: 'true' as const, threshold: null },
];
const run = (_lib: 'x1', ex: Extraction, docs: { id: string; text: string }[], q = '') => XD.decide(XR.resolve(ex, docs), docs, q);
function corr(t11: string, t18: string, o: { s18?: boolean; sup18?: string[]; extra?: [ExtractedDoc, string][] } = {}) {
  const docs = [P, { id: 'D10', text: 'Official transcript dated 1 Nov: Kiran Das, CGPA 7.0, zero active backlogs.' },
    { id: 'D11', text: t11 }, { id: 'D18', text: t18 }, ...(o.extra ?? []).map(([d, t]) => ({ id: d.id, text: t }))];
  const ex = { target_student: 'Kiran Das',
    documents: [doc('D7', 'final_policy'), doc('D10', 'official_record'), doc('D11', 'official_correction', ['D10']),
      doc('D18', 'official_correction', o.sup18 ?? ['D10'], o.s18 ?? true), ...(o.extra ?? []).map(([d]) => d)],
    criteria: crit,
    facts: [fact('D10', 'cgpa', 7.0), fact('D10', 'no_active_backlogs', null, true), fact('D11', 'cgpa', 7.4), fact('D18', 'cgpa', 7.7)],
  } as unknown as Extraction;
  return { x: run('x1', ex, docs) };
}
const C10 = 'Official correction dated 10 Nov to the 1 Nov transcript: Kiran Das CGPA corrected to 7.4.';
const C18 = 'Official correction dated 18 Nov to the 1 Nov transcript: Kiran Das CGPA corrected to 7.7.';

describe('fix 1 must not fire / must not change the answer', () => {
  it('B1 newest correction withdrawn: the older correction (7.4) stands -> ineligible', () => {
    const r = corr(C10, C18, { extra: [[doc('D20', 'official_record', ['D18']), 'Notice dated 20 Nov: the 18 Nov correction is withdrawn.']] });
    expect(r.x.decision).toBe('ineligible'); // base: ineligible
  });
  it('B2 undated correction that names the date of the record it corrects is still undated', () => {
    const r = corr(C10, 'Official correction to the transcript dated 1 Nov: Kiran Das CGPA corrected to 7.7.');
    expect(r.x.decision).toBe('insufficient_info'); // base answer
  });
  it('B3 correction about a different student does not compete', () => {
    const r = corr(C10, C18.replace('Kiran Das', 'Ravi Rao'), { s18: false });
    expect(r.x.decision).toBe('ineligible'); // base answer
  });
  it('B4 mixed year styles (2026-11-10 vs 18 Nov) do not fire', () => {
    const r = corr(C10.replace('10 Nov', '2026-11-10'), C18);
    expect(r.x.decision).toBe('insufficient_info'); // base answer
  });
  it('B5 10/11/2026 vs 2026-11-18: newest wins', () => {
    expect(corr(C10.replace('10 Nov', '10/11/2026'), C18.replace('18 Nov', '2026-11-18')).x.decision).toBe('eligible');
  });
  it('B6 US date 11/18/2026 is not read as a valid date', () => {
    expect(XR.ownDate('Correction dated 11/18/2026: CGPA 7.7')).toBeNull();
  });
  it('B7 correction dated before the original still orders among corrections', () => {
    expect(corr(C10.replace('10 Nov', '25 Oct'), C18).x.decision).toBe('eligible');
  });
  it('B8 corrections of different records do not compete', () => {
    expect(corr(C10, C18, { sup18: ['D99'] }).x.decision).toBe('insufficient_info'); // base answer
  });
});

// fix 3 companions
function comp(policyTexts: [string, ExtractedDoc['kind']][], recs: [string, string, ExtractedDoc['kind'], boolean][], facts: Fact[], q = '') {
  const docs = [...policyTexts.map(([t], i) => ({ id: `P${i + 1}`, text: t })), ...recs.map(([id, t]) => ({ id, text: t }))];
  const ex = { target_student: 'Kiran Das',
    documents: [...policyTexts.map(([, k], i) => doc(`P${i + 1}`, k)), ...recs.map(([id, , k, s]) => doc(id, k, [], s))],
    criteria: [{ key: 'cgpa', policy_doc: 'P1', description: 'CGPA', op: 'gte', threshold: 7.5 },
      { key: 'no_active_backlogs', policy_doc: 'P1', description: 'no active backlogs', op: 'true', threshold: null }],
    facts } as unknown as Extraction;
  return run('x1', ex, docs, q);
}
const okFacts = [fact('R1', 'cgpa', 8.0), fact('R2', 'no_active_backlogs', null, true)];
describe('fix 3 companions must not add what gold would not cite', () => {
  it('C1 addendum standing alone adds nothing', () => {
    const a = comp([['Addendum to the final policy: CGPA at least 7.5, no active backlogs.', 'final_policy']],
      [['R1', 'Transcript: Kiran Das CGPA 8.0', 'official_record', true], ['R2', 'Kiran Das: zero active backlogs', 'official_record', true]], okFacts);
    expect([...a.evidence].sort()).toEqual(['P1', 'R1', 'R2']);
  });
  it('C2 final that mentions the draft in passing does not pull the draft in', () => {
    const a = comp([['FINAL policy (replaces the draft of 1 Nov): CGPA at least 7.5 and no active backlogs.', 'final_policy'],
      ['DRAFT policy: CGPA at least 7.0 and no active backlogs.', 'draft_policy']],
      [['R1', 'Transcript: Kiran Das CGPA 8.0', 'official_record', true], ['R2', 'Kiran Das: zero active backlogs', 'official_record', true]], okFacts);
    expect(a.evidence).not.toContain('P2');
  });
  it('C3 negated "do not remain as in the draft" does not pull the draft in', () => {
    const a = comp([['FINAL policy: CGPA at least 7.5. Backlog rules do not remain as in the draft; no active backlogs.', 'final_policy'],
      ['DRAFT policy: CGPA at least 7.0 and no active backlogs.', 'draft_policy']],
      [['R1', 'Transcript: Kiran Das CGPA 8.0', 'official_record', true], ['R2', 'Kiran Das: zero active backlogs', 'official_record', true]], okFacts);
    expect(a.evidence).not.toContain('P2');
  });
  it('C4 identity already proved by name: no roll link added', () => {
    const a = comp([['FINAL policy: CGPA at least 7.5 and no active backlogs.', 'final_policy']],
      [['R1', 'Transcript: Kiran Das, roll 21CS045, CGPA 8.0', 'official_record', true], ['R2', 'Kiran Das (21CS045): zero active backlogs', 'official_record', true],
        ['R3', 'ID card: Kiran Das, roll 21CS045', 'official_record', true]], okFacts);
    expect(a.evidence).not.toContain('R3');
  });
  it('C5 an ordinal like "10th" is not a roll number', () => {
    const a = comp([['FINAL policy: CGPA at least 7.5 and no active backlogs.', 'final_policy']],
      [['R1', 'Transcript: Kiran Das CGPA 8.0', 'official_record', true], ['R2', 'Backlog report issued 10th Nov: zero active backlogs.', 'official_record', true],
        ['R3', 'Hostel record for Kiran Das, issued 10th Nov.', 'official_record', true]], okFacts);
    expect(a.evidence).not.toContain('R3');
  });
  it('C6 roll link never comes from a rumour or another student', () => {
    const a = comp([['FINAL policy: CGPA at least 7.5 and no active backlogs.', 'final_policy']],
      [['R1', 'Transcript: Kiran Das CGPA 8.0', 'official_record', true], ['R2', 'Roll 21CS045: zero active backlogs', 'official_record', true],
        ['R4', 'WhatsApp: Kiran Das is roll 21CS045', 'unofficial_message', true], ['R5', 'Kiran Das, roll 21CS045 (other batch)', 'official_record', false]], okFacts);
    expect(a.evidence).not.toContain('R4');
    expect(a.evidence).not.toContain('R5');
  });
  it('C7 evidence never grows past 5 ids', () => {
    const a = comp([['Addendum to the final policy: CGPA at least 7.5 and no active backlogs.', 'final_policy'],
      ['FINAL policy A.', 'final_policy'], ['FINAL policy B.', 'final_policy'], ['FINAL policy C.', 'final_policy']],
      [['R1', 'Transcript: Kiran Das CGPA 8.0', 'official_record', true], ['R2', 'Roll 21CS045: zero active backlogs', 'official_record', true],
        ['R3', 'Kiran Das roll 21CS045', 'official_record', true]], okFacts);
    expect(a.evidence.length).toBeLessThanOrEqual(5);
  });
});

// X2 near-variants of the three fixed breaks (base 7ba941e answers in comments)
describe('X2 B1 variants: a withdrawn member turns the date order off', () => {
  const W = (id: string, sup: string, t: string): [ExtractedDoc, string] => [doc(id, 'official_record', [sup]), t];
  it('B1a older correction withdrawn: the newer one (7.7) stands -> eligible', () => {
    const r = corr(C10, C18, { extra: [W('D20', 'D11', 'Notice dated 20 Nov: the 10 Nov correction is withdrawn.')] });
    expect(r.x.decision).toBe('eligible'); // base: eligible
    expect([...r.x.evidence].sort()).toEqual(['D10', 'D18', 'D20', 'D7']);
  });
  it('B1b newest cancelled by a value-less official correction -> the 7.4 stands', () => {
    const r = corr(C10, C18, { extra: [[doc('D20', 'official_correction', ['D18']), 'Official correction dated 20 Nov: the 18 Nov correction is cancelled.']] });
    expect(r.x.decision).toBe('ineligible'); // base: ineligible
    expect(r.x.evidence).toEqual(['D7', 'D11']);
  });
  it('B1c withdrawn newest on a resolver level: no member is marked outdated', () => {
    const docs = [P, { id: 'D10', text: 'x' }, { id: 'D11', text: C10 }, { id: 'D18', text: C18 }, { id: 'D20', text: 'Notice dated 20 Nov: the 18 Nov correction is withdrawn.' }];
    const ex = { target_student: 'Kiran Das', criteria: crit,
      documents: [doc('D7', 'final_policy'), doc('D10', 'official_record'), doc('D11', 'official_correction', ['D10']), doc('D18', 'official_correction', ['D10']), doc('D20', 'official_record', ['D18'])],
      facts: [fact('D10', 'cgpa', 7.0), fact('D11', 'cgpa', 7.4), fact('D18', 'cgpa', 7.7)] } as unknown as Extraction;
    const r = XR.resolve(ex, docs);
    expect(r.facts.filter((f) => f.criterion_key === 'cgpa').map((f) => f.doc_id)).toEqual(['D11']);
    expect(r.ignored.find((g) => g.id === 'D11')).toBeUndefined();
  });
});
describe('X2 B2 variants: a date that belongs to the corrected record is not the correction\'s date', () => {
  it('B2a "correction of the transcript dated 1 Nov" is undated -> base answer', () => {
    expect(corr(C10, 'Official correction of the transcript dated 1 Nov: Kiran Das CGPA corrected to 7.7.').x.decision).toBe('insufficient_info');
  });
  it('B2b "This corrects the transcript dated 25 Nov" is undated -> base answer', () => {
    expect(XR.ownDate('This corrects the transcript dated 25 Nov. Kiran Das CGPA corrected to 7.7.')).toBeNull();
    expect(corr(C10, 'This corrects the transcript dated 25 Nov. Kiran Das CGPA corrected to 7.7.').x.decision).toBe('insufficient_info');
  });
  it('B2c own "Date:" in a later clause still counts -> newest (18 Nov, 7.7) wins', () => {
    expect(XR.ownDate('Official correction to the transcript dated 1 Nov. Date: 18 Nov. CGPA 7.7.')?.v).toBe(1118);
    expect(corr(C10, 'Official correction to the transcript dated 1 Nov. Date: 18 Nov. Kiran Das CGPA corrected to 7.7.').x.decision).toBe('eligible'); // base: insufficient_info (fix 1 on purpose)
  });
});
describe('X2 C5 variants: ordinals and dates are not ids, real rolls still link', () => {
  const base2 = (r2: string, r3: string) => comp([['FINAL policy: CGPA at least 7.5 and no active backlogs.', 'final_policy']],
    [['R1', 'Transcript: Kiran Das CGPA 8.0', 'official_record', true], ['R2', r2, 'official_record', true], ['R3', r3, 'official_record', true]], okFacts);
  it('C5a "21st" / "3rd" ordinals do not link', () => {
    expect(base2('Backlog report, 21st session, issued 3rd Dec: zero active backlogs.', 'Kiran Das: library card, 21st session, issued 3rd Dec.').evidence).not.toContain('R3');
  });
  it('C5b dates like 10-Nov-2026 and Nov-2026 do not link', () => {
    expect(base2('Backlog report 10-Nov-2026 (term Nov-2026): zero active backlogs.', 'Kiran Das hostel slip 10-Nov-2026, term Nov-2026.').evidence).not.toContain('R3');
  });
  it('C5c a real roll beside an ordinal date still links', () => {
    const a = base2('Roll 21CS045, report issued 10th Nov: zero active backlogs.', 'ID card issued 10th Nov: Kiran Das, roll 21CS045.');
    expect([...a.evidence].sort()).toEqual(['P1', 'R1', 'R2', 'R3']);
  });
});
