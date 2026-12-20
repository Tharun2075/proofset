import { describe, expect, it } from 'vitest';
import { decide } from '../lib/decide';
import { resolve } from '../lib/resolve';
import type { Extraction } from '../lib/types';

const doc = (id: string, kind: Extraction['documents'][number]['kind'], supersedes: string[] = []) => ({
  id, kind, about_target_student: true, about_target_drive: true, supersedes, supersede_scope: 'full' as const,
});
const f = (doc_id: string, key: string, v: number) => ({ doc_id, criterion_key: key, value_text: String(v), value_number: v, value_bool: null, status: 'unknown' as const, quote: '' });
const docs = ['P1', 'P2', 'R1', 'R2'].map((id) => ({ id, text: id }));

describe('R2-2 ineligible cites the disqualifier with the fewest ids', () => {
  it('an earlier addendum-rule failure (3 ids) loses to a later base-rule failure (2 ids)', () => {
    const ex: Extraction = {
      target_student: 'S', target_drive: 'D',
      documents: [doc('P1', 'final_policy'), doc('P2', 'final_policy'), doc('R1', 'official_record'), doc('R2', 'official_record')],
      criteria: [
        { key: 'cgpa', policy_doc: 'P1', description: 'CGPA at least 7', op: 'gte', threshold: 7 },
        { key: 'attendance', policy_doc: 'P2', description: 'attendance at least 75', op: 'gte', threshold: 75 },
      ],
      facts: [f('R1', 'attendance', 60), f('R1', 'cgpa', 8), f('R2', 'cgpa', 8)],
    };
    // attendance fails per R1 (P2 + R1 = 2 ids); make cgpa fail in R2 too, but via base policy P1 + R2 = 2 ids: tie -> earliest proof R1
    expect(decide(resolve(ex, docs), docs).evidence).toEqual(['P2', 'R1']);
  });
  it('a restored record needing its withdrawal notice (3 ids) loses to a later plain failure (2 ids)', () => {
    const d2 = ['P1', 'R1', 'C1', 'W1', 'R2'].map((id) => ({ id, text: id }));
    const ex: Extraction = {
      target_student: 'S', target_drive: 'D',
      documents: [doc('P1', 'final_policy'), doc('R1', 'official_record'), doc('C1', 'official_correction', ['R1']), doc('W1', 'official_correction', ['C1']), doc('R2', 'official_record')],
      criteria: [
        { key: 'cgpa', policy_doc: 'P1', description: 'CGPA at least 7', op: 'gte', threshold: 7 },
        { key: 'backlogs', policy_doc: 'P1', description: 'backlogs at most 0', op: 'lte', threshold: 0 },
      ],
      // R1 says cgpa 6, C1 corrected it to 8, W1 withdrew C1 (no value): R1 stands and needs W1 to be cited.
      // R2 plainly shows 2 backlogs: P1 + R2 is the shorter proof.
      facts: [f('R1', 'cgpa', 6), f('C1', 'cgpa', 8), f('R2', 'backlogs', 2)],
    };
    const r = resolve(ex, d2);
    expect(r.restoredBy.R1).toEqual(['W1']);
    const a = decide(r, d2);
    expect(a.decision).toBe('ineligible');
    expect(a.evidence).toEqual(['P1', 'R2']);
  });
});
