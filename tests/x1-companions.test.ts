import { describe, expect, it } from 'vitest';
import { decide } from '../lib/decide';
import { resolve } from '../lib/resolve';
import type { Extraction, ExtractedDoc, Fact } from '../lib/types';

// X1 fix 3: records that prove their part only together with another one named in their own text.
const doc = (id: string, kind: ExtractedDoc['kind'], supersedes: string[] = []): ExtractedDoc =>
  ({ id, kind, about_target_student: true, about_target_drive: true, supersedes, supersede_scope: 'full' });
const fact = (doc_id: string, key: string, v: number | null, b: boolean | null = null): Fact =>
  ({ doc_id, criterion_key: key, value_text: String(v ?? b), value_number: v, value_bool: b, status: 'unknown', quote: '' });
const cgpa = (p: string, t = 7.5) => ({ key: 'cgpa', policy_doc: p, description: 'CGPA at least', op: 'gte' as const, threshold: t });
const backlogs = (p: string) => ({ key: 'no_active_backlogs', policy_doc: p, description: 'zero active backlogs', op: 'true' as const, threshold: null });
type D = { id: string; text: string };
const run = (docs: D[], ex: Partial<Extraction>, q = '') =>
  decide(resolve({ target_student: 'Meera Pandey', target_drive: 'Corvid', gaps: [], ...ex } as Extraction, docs), docs, q);
const sorted = (a: string[]) => [...a].sort();

describe('final keeps the draft conditions ("remain as in the draft")', () => {
  const draft = { id: 'D4', text: 'DRAFT policy, Corvid drive (2 Dec): CGPA at least 7.0; zero active backlogs; Class XII at least 60%.' };
  const remain = { id: 'D5', text: 'FINAL policy, Corvid drive (9 Dec): CGPA at least 7.5. All other conditions remain as in the draft of 2 Dec.' };
  const rec = { id: 'D26', text: 'Official transcript: Meera Pandey, CGPA 8.1, 2 active backlogs.' };
  const ex = (final: D) => ({
    documents: [doc('D4', 'draft_policy'), doc(final.id, 'final_policy', ['D4']), doc('D26', 'official_record')],
    criteria: [cgpa(final.id), backlogs(final.id)],
    facts: [fact('D26', 'cgpa', 8.1), fact('D26', 'no_active_backlogs', null, false)],
  });
  it('cites the draft when the deciding condition comes from it', () => {
    const a = run([draft, remain, rec], ex(remain));
    expect(a.decision).toBe('ineligible');
    expect(sorted(a.evidence)).toEqual(['D26', 'D4', 'D5']);
  });
  it('does not cite the draft when the final restates the deciding condition', () => {
    const own = { id: 'D5', text: 'FINAL policy, Corvid drive: CGPA at least 7.5 and zero active backlogs. All other conditions remain as in the draft.' };
    expect(sorted(run([draft, own, rec], ex(own)).evidence)).toEqual(['D26', 'D5']);
  });
  it('plain final (no "remain" wording) never cites the draft', () => {
    const plain = { id: 'D5', text: 'FINAL policy, Corvid drive: CGPA at least 7.5; no active backlogs.' };
    expect(sorted(run([draft, plain, rec], ex(plain)).evidence)).toEqual(['D26', 'D5']);
  });
});

describe('addendum to the final policy', () => {
  const fin = { id: 'D15', text: 'FINAL policy, Fenwick Bank drive: CGPA at least 7.0.' };
  const rec = { id: 'D23', text: 'Library office: Meera Pandey has pending library dues of Rs 400.' };
  const lib = (p: string) => ({ key: 'no_library_dues', policy_doc: p, description: 'no pending library dues', op: 'true' as const, threshold: null });
  const ex = (add: D) => ({
    documents: [doc('D15', 'final_policy'), doc(add.id, 'final_policy'), doc('D23', 'official_record')],
    criteria: [cgpa('D15', 7.0), lib(add.id)],
    facts: [fact('D23', 'no_library_dues', null, false)],
  });
  it('cites the final it amends with the addendum', () => {
    const add = { id: 'D13', text: 'Official addendum to the final Fenwick Bank policy (8 Dec): candidates must also have no pending library dues.' };
    expect(sorted(run([fin, add, rec], ex(add)).evidence)).toEqual(['D13', 'D15', 'D23']);
  });
  it('a second final that is not an addendum adds nothing', () => {
    const add = { id: 'D13', text: 'FINAL policy, Fenwick Bank drive, part B: no pending library dues.' };
    expect(sorted(run([fin, add, rec], ex(add)).evidence)).toEqual(['D13', 'D23']);
  });
});

describe('record naming the student only by roll number', () => {
  const fin = { id: 'D11', text: 'FINAL policy, Northwind drive: CGPA at least 6.5 and no active backlogs.' };
  const roll = { id: 'D4', text: 'Official exam cell backlog statement by roll number: 21CS044 - 2 active backlogs; 21CS051 - 0.' };
  const link = { id: 'D24', text: 'Official exam-cell transcript: Meera Pandey, roll 21CS044, CGPA 7.2.' };
  const ex = {
    documents: [doc('D11', 'final_policy'), doc('D4', 'official_record'), doc('D24', 'official_record')],
    criteria: [cgpa('D11', 6.5), backlogs('D11')],
    facts: [fact('D24', 'cgpa', 7.2), fact('D4', 'no_active_backlogs', null, false)],
  };
  it('adds the record linking the roll to the name', () => {
    expect(sorted(run([fin, roll, link], ex).evidence)).toEqual(['D11', 'D24', 'D4']);
  });
  it('not when the question gives the roll', () => {
    expect(sorted(run([fin, roll, link], ex, 'Is Meera Pandey (21CS044) eligible?').evidence)).toEqual(['D11', 'D4']);
  });
  it('not when the question gives the roll, even if a named table shares other rolls', () => {
    const table = { id: 'D24', text: 'Official registrar list: Meera Pandey 21CS044 CGPA 7.2; Ravi Iyer 21CS051 CGPA 8.0.' };
    expect(sorted(run([fin, roll, table], ex, 'Is Meera Pandey (21CS044) eligible?').evidence)).toEqual(['D11', 'D4']);
  });
  it('not when the proof names the student', () => {
    const named = { id: 'D4', text: 'Official backlog statement: Meera Pandey (21CS044) - 2 active backlogs.' };
    expect(sorted(run([fin, named, link], ex).evidence)).toEqual(['D11', 'D4']);
  });
});
