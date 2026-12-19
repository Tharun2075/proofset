export type Decision = 'eligible' | 'ineligible' | 'insufficient_info';
export const DECISIONS: Decision[] = ['eligible', 'ineligible', 'insufficient_info'];

export interface Doc {
  id: string;
  text: string;
}

export interface CaseInput {
  caseId: string;
  /** the key spelling the caller used for the case id (case_id, caseId, id, ...) */
  caseKey: string;
  question: string;
  docs: Doc[];
}

export type DocKind =
  | 'final_policy'
  | 'draft_policy'
  | 'official_record'
  | 'official_correction'
  | 'unofficial_message'
  | 'other';

export interface ExtractedDoc {
  id: string;
  kind: DocKind;
  about_target_student: boolean;
  about_target_drive: boolean;
  supersedes: string[];
  supersede_scope: 'full' | 'partial';
  note?: string;
}

export type Op = 'gte' | 'lte' | 'gt' | 'lt' | 'eq' | 'true' | 'false' | 'other';

export interface Criterion {
  key: string;
  policy_doc: string;
  description: string;
  op: Op;
  threshold: number | null;
}

export interface Fact {
  doc_id: string;
  criterion_key: string;
  value_text: string;
  value_number: number | null;
  value_bool: boolean | null;
  status: 'meets' | 'fails' | 'unknown';
  quote: string;
}

export interface Extraction {
  target_student: string;
  target_drive: string;
  documents: ExtractedDoc[];
  criteria: Criterion[];
  facts: Fact[];
  /** official documents that say a criterion's value (or the final threshold) is pending / withheld / not on file */
  gaps?: { criterion_key: string; doc_id: string }[];
}

export type CriterionState = 'met' | 'failed' | 'conflict' | 'missing';

export interface CriterionTrace {
  key: string;
  description: string;
  policy_doc: string;
  state: CriterionState;
  meets: string[];
  fails: string[];
  quotes: { doc_id: string; quote: string; status: string }[];
}

export interface Ignored {
  id: string;
  reason: string;
}

export interface EngineAnswer {
  decision: Decision;
  evidence: string[];
  governing: string[];
  criteria: CriterionTrace[];
  ignored: Ignored[];
  why: string;
}

export interface Answer {
  decision: Decision;
  evidence: string[];
}
