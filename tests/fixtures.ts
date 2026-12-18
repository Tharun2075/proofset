import type { Extraction } from '../lib/types';

/** Hand-written extractor outputs for the samples (what a correct extraction looks like). */
const doc = (id: string, kind: Extraction['documents'][number]['kind'], extra: Partial<Extraction['documents'][number]> = {}) => ({
  id, kind, about_target_student: true, about_target_drive: true, supersedes: [], supersede_scope: 'full' as const, note: '', ...extra,
});
const fact = (doc_id: string, criterion_key: string, value_number: number | null, status: 'meets' | 'fails' | 'unknown', quote = '') => ({
  doc_id, criterion_key, value_text: String(value_number), value_number, value_bool: null, status, quote,
});

export const DEMO_EX: Extraction = {
  target_student: 'Asha', target_drive: 'Nexa',
  documents: [doc('D1', 'final_policy'), doc('D2', 'draft_policy'), doc('D3', 'official_record'), doc('D4', 'unofficial_message'), doc('D5', 'official_record')],
  criteria: [
    { key: 'cgpa', policy_doc: 'D1', description: 'CGPA at least 7.0', op: 'gte', threshold: 7 },
    { key: 'active_backlogs', policy_doc: 'D1', description: 'zero active backlogs', op: 'lte', threshold: 0 },
    { key: 'cgpa', policy_doc: 'D2', description: 'CGPA at least 7.5', op: 'gte', threshold: 7.5 },
  ],
  facts: [
    fact('D3', 'cgpa', 7.2, 'meets', 'cumulative CGPA 7.2'),
    fact('D4', 'active_backlogs', 1, 'fails', 'still has a backlog'),
    fact('D5', 'active_backlogs', 0, 'meets', 'no active backlogs'),
  ],
};

export const ORBIX_EX: Extraction = {
  target_student: 'Ravi Menon', target_drive: 'Orbix',
  documents: [doc('D1', 'final_policy'), doc('D2', 'official_record'), doc('D3', 'official_correction', { supersedes: ['D2'], supersede_scope: 'partial' }), doc('D4', 'unofficial_message')],
  criteria: [
    { key: 'cgpa', policy_doc: 'D1', description: 'minimum CGPA 8.0', op: 'gte', threshold: 8 },
    { key: 'active_backlogs', policy_doc: 'D1', description: 'at most one active backlog', op: 'lte', threshold: 1 },
  ],
  facts: [
    fact('D2', 'cgpa', 8.1, 'meets'), fact('D2', 'active_backlogs', 0, 'meets'),
    fact('D3', 'cgpa', 7.8, 'fails'), fact('D4', 'cgpa', 8.0, 'meets'),
  ],
};

export const LUMEN_EX: Extraction = {
  target_student: 'Meera Iyer', target_drive: 'Lumen',
  documents: [doc('D1', 'final_policy'), doc('D2', 'official_record'), doc('D3', 'official_record'), doc('D4', 'official_record')],
  criteria: [
    { key: 'cgpa', policy_doc: 'D1', description: 'CGPA 6.5 or higher', op: 'gte', threshold: 6.5 },
    { key: 'active_backlogs', policy_doc: 'D1', description: 'no active backlogs', op: 'lte', threshold: 0 },
  ],
  facts: [fact('D2', 'cgpa', 7.0, 'meets'), fact('D3', 'active_backlogs', 0, 'meets'), fact('D4', 'active_backlogs', 1, 'fails')],
};

export const ZENTRO_EX: Extraction = {
  target_student: 'Kabir Rao', target_drive: 'Zentro',
  documents: [doc('D1', 'draft_policy'), doc('D2', 'final_policy', { supersedes: ['D1'] }), doc('D3', 'official_record'), doc('D4', 'official_record', { about_target_student: false }), doc('D5', 'unofficial_message')],
  criteria: [
    { key: 'cgpa', policy_doc: 'D1', description: 'CGPA at least 7.0', op: 'gte', threshold: 7 },
    { key: 'cgpa', policy_doc: 'D2', description: 'CGPA at least 6.0', op: 'gte', threshold: 6 },
    { key: 'active_backlogs', policy_doc: 'D2', description: 'no active backlogs', op: 'lte', threshold: 0 },
  ],
  facts: [
    fact('D3', 'cgpa', 6.4, 'fails'), // model judged against the draft by mistake; code recomputes
    fact('D3', 'active_backlogs', 0, 'meets'),
    fact('D4', 'cgpa', 5.2, 'fails'), fact('D4', 'active_backlogs', 2, 'fails'),
  ],
};
