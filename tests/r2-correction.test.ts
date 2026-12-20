import { describe, expect, it } from 'vitest';
import { decide } from '../lib/decide';
import { resolve } from '../lib/resolve';
import type { Extraction } from '../lib/types';

type Kind = Extraction['documents'][number]['kind'];
const doc = (id: string, kind: Kind, supersedes: string[] = [], scope: 'full' | 'partial' = 'full') => ({
  id, kind, about_target_student: kind !== 'final_policy', about_target_drive: true, supersedes, supersede_scope: scope,
});
const P = { id: 'P1', text: 'Kestrel Systems drive: CGPA of at least 7.5 and no more than 1 active backlog.' };
const crit: Extraction['criteria'] = [
  { key: 'cgpa', policy_doc: 'P1', description: 'CGPA of at least 7.5', op: 'gte', threshold: 7.5 },
  { key: 'backlogs', policy_doc: 'P1', description: 'No more than 1 active backlog', op: 'lte', threshold: 1 },
];
const fact = (doc_id: string, criterion_key: string, n: number, status: 'meets' | 'fails', quote: string) =>
  ({ doc_id, criterion_key, value_text: String(n), value_number: n, value_bool: null, status, quote });

describe('R2-8 correction citation rule', () => {
  it('a standalone (full) correction cites itself only, never the record it replaced', () => {
    const docs = [
      P,
      { id: 'R1', text: 'Transcript. Student: Arjun Rao. CGPA 7.1. Active backlogs: 0.' },
      { id: 'C1', text: 'Corrected transcript replacing R1. Student: Arjun Rao. CGPA 7.9. Active backlogs: 0.' },
    ];
    const ex: Extraction = {
      target_student: 'Arjun Rao', target_drive: 'Kestrel Systems',
      documents: [doc('P1', 'final_policy'), doc('R1', 'official_record'), doc('C1', 'official_correction', ['R1'], 'full')],
      criteria: crit,
      facts: [
        fact('R1', 'cgpa', 7.1, 'fails', 'CGPA 7.1'), fact('R1', 'backlogs', 0, 'meets', 'Active backlogs: 0'),
        fact('C1', 'cgpa', 7.9, 'meets', 'CGPA 7.9'), fact('C1', 'backlogs', 0, 'meets', 'Active backlogs: 0'),
      ],
    };
    const a = decide(resolve(ex, docs), docs);
    expect(a.decision).toBe('eligible');
    expect(a.evidence).toEqual(['P1', 'C1']);
  });
  it('a partial (delta) correction cites the base for its other facts plus the correction', () => {
    const docs = [
      P,
      { id: 'R1', text: 'Transcript. Student: Arjun Rao. CGPA 7.1. Active backlogs: 0.' },
      { id: 'C1', text: 'Correction to R1, CGPA only. Student: Arjun Rao. Revised CGPA 7.9.' },
    ];
    const ex: Extraction = {
      target_student: 'Arjun Rao', target_drive: 'Kestrel Systems',
      documents: [doc('P1', 'final_policy'), doc('R1', 'official_record'), doc('C1', 'official_correction', ['R1'], 'partial')],
      criteria: crit,
      facts: [
        fact('R1', 'cgpa', 7.1, 'fails', 'CGPA 7.1'), fact('R1', 'backlogs', 0, 'meets', 'Active backlogs: 0'),
        fact('C1', 'cgpa', 7.9, 'meets', 'Revised CGPA 7.9'),
      ],
    };
    const a = decide(resolve(ex, docs), docs);
    expect(a.decision).toBe('eligible');
    expect(a.evidence).toEqual(['P1', 'R1', 'C1']);
  });
});
