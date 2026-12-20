import { describe, expect, it } from 'vitest';
import { decide } from '../lib/decide';
import { resolve } from '../lib/resolve';
import type { Extraction } from '../lib/types';

// Hand-made extraction in the shape the waiver prompt asks for (D4 = waiver of the CGPA rule).
const docs = [
  { id: 'D1', text: 'Final policy: CGPA at least 7.0 and zero active backlogs.' },
  { id: 'D2', text: 'Registrar: CGPA 6.8. No active backlogs.' },
  { id: 'D4', text: 'Placement office: CGPA requirement waived for this student.' },
];
const ex = (status: 'meets' | 'unknown', waiverKind: 'official_correction' | 'official_record'): Extraction => ({
  target_student: 'S', target_drive: 'X',
  documents: [
    { id: 'D1', kind: 'final_policy', about_target_student: true, about_target_drive: true, supersedes: [], supersede_scope: 'full' },
    { id: 'D2', kind: 'official_record', about_target_student: true, about_target_drive: true, supersedes: [], supersede_scope: 'full' },
    { id: 'D4', kind: waiverKind, about_target_student: true, about_target_drive: true, supersedes: waiverKind === 'official_correction' ? ['D2'] : [], supersede_scope: 'partial' },
  ],
  criteria: [
    { key: 'cgpa', policy_doc: 'D1', description: 'cgpa', op: 'gte', threshold: 7 },
    { key: 'active_backlogs', policy_doc: 'D1', description: 'backlogs', op: 'lte', threshold: 0 },
  ],
  facts: [
    { doc_id: 'D2', criterion_key: 'cgpa', value_text: 'CGPA 6.8', value_number: 6.8, value_bool: null, status: 'fails', quote: 'CGPA 6.8' },
    { doc_id: 'D2', criterion_key: 'active_backlogs', value_text: 'no active backlogs', value_number: 0, value_bool: null, status: 'meets', quote: 'No active backlogs' },
    { doc_id: 'D4', criterion_key: 'cgpa', value_text: status === 'meets' ? 'waived' : 'pending', value_number: null, value_bool: null, status, quote: 'CGPA requirement waived' },
  ],
} as unknown as Extraction);

describe('waivers', () => {
  it('a granted waiver passes the waived rule and is cited', () => {
    const a = decide(resolve(ex('meets', 'official_correction'), docs), docs);
    console.log('granted', a.decision, a.evidence);
    expect(a.decision).toBe('eligible');
    expect(a.evidence).toContain('D4');
  });
  it('a pending waiver does not turn a fail into a pass', () => {
    const a = decide(resolve(ex('unknown', 'official_record'), docs), docs);
    console.log('pending', a.decision, a.evidence);
    expect(a.decision).not.toBe('eligible');
  });
});
