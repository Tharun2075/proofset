import { describe, expect, it } from 'vitest';
import { decide } from '../lib/decide';
import { ownDate, resolve } from '../lib/resolve';
import type { Extraction, ExtractedDoc, Fact } from '../lib/types';

// X1 fix 1: "An official correction replaces the earlier record" -> dated corrections of one record are a sequence.
const doc = (id: string, kind: ExtractedDoc['kind'], supersedes: string[] = [], student = true): ExtractedDoc =>
  ({ id, kind, about_target_student: student, about_target_drive: true, supersedes, supersede_scope: 'partial' });
const fact = (doc_id: string, key: string, v: number | null, b: boolean | null = null): Fact =>
  ({ doc_id, criterion_key: key, value_text: String(v ?? b), value_number: v, value_bool: b, status: 'unknown', quote: '' });
const policy = { id: 'D7', text: 'FINAL policy: CGPA at least 7.5 and no active backlogs.' };
const criteria = [
  { key: 'cgpa', policy_doc: 'D7', description: 'CGPA', op: 'gte' as const, threshold: 7.5 },
  { key: 'no_active_backlogs', policy_doc: 'D7', description: 'no active backlogs', op: 'true' as const, threshold: null },
];
function k33(t11: string, t18: string, sup11 = ['D10'], sup18 = ['D10']) {
  const docs = [policy,
    { id: 'D10', text: 'Official exam-cell transcript dated 1 Nov: Kiran Das, CGPA 7.0, zero active backlogs.' },
    { id: 'D11', text: t11 }, { id: 'D18', text: t18 }];
  const ex: Extraction = {
    documents: [doc('D7', 'final_policy'), doc('D10', 'official_record'), doc('D11', 'official_correction', sup11), doc('D18', 'official_correction', sup18)],
    criteria,
    facts: [fact('D10', 'cgpa', 7.0), fact('D10', 'no_active_backlogs', null, true), fact('D11', 'cgpa', 7.4), fact('D18', 'cgpa', 7.7)],
  } as Extraction;
  return decide(resolve(ex, docs), docs);
}
const C11 = 'Official exam-cell correction dated 10 Nov to the 1 Nov transcript: Kiran Das CGPA corrected to 7.4.';
const C18 = 'Official exam-cell correction dated 18 Nov to the 1 Nov transcript: Kiran Das CGPA corrected to 7.7.';

describe('ownDate', () => {
  it('reads the date the document carries, not a date it mentions', () => {
    expect(ownDate(C11)!.v).toBe(1110);
    expect(ownDate('CORRIGENDUM No. 7, dated 03.12.2026')!.v).toBe(20261203);
    expect(ownDate('Date: Dec 27, 2026\nSubject: x')!.v).toBe(20261227);
    expect(ownDate('Notice issued on 2026-11-03.')!.v).toBe(20261103);
    expect(ownDate('Correction to the 1 Nov transcript: CGPA 7.4')).toBeNull();
  });
});

describe('dated corrections of the same record (k-33 shape)', () => {
  it('the newest correction replaces the older one: no conflict', () => {
    const a = k33(C11, C18);
    expect(a.decision).toBe('eligible');
    expect([...a.evidence].sort()).toEqual(['D10', 'D18', 'D7']);
  });
  it('order in the packet does not matter, only the dates', () => {
    const a = k33(C18.replace('7.7', '7.4'), C11.replace('7.4', '7.7'));
    // D11 now carries 18 Nov text but 7.4 fact: the 18 Nov one (D11, 7.4) wins -> fails 7.5
    expect(a.decision).toBe('ineligible');
  });
  it('unlinked corrections with one record they can correct follow the same rule', () => {
    expect(k33(C11, C18, [], []).decision).toBe('eligible');
  });
});

describe('must NOT fire (plain wording)', () => {
  it('undated corrections stay an equal-authority conflict', () => {
    const a = k33('Correction to the 1 Nov transcript: CGPA 7.4.', 'Correction to the 1 Nov transcript: CGPA 7.7.');
    expect(a.decision).toBe('insufficient_info');
  });
  it('two corrections with the same date stay a conflict', () => {
    expect(k33(C11, C18.replace('18 Nov', '10 Nov')).decision).toBe('insufficient_info');
  });
  it('corrections of different records do not compete', () => {
    expect(k33(C11, C18, ['D10'], ['D99']).decision).toBe('insufficient_info');
  });
  it('one dated, one undated: no ordering', () => {
    expect(k33(C11, 'Correction: CGPA corrected to 7.7.').decision).toBe('insufficient_info');
  });
});
