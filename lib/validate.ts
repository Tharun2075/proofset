import { DECISIONS, type Answer, type Decision, type Doc } from './types';

const POLICY_RE = /\b(polic(y|ies)|criteria|eligib|requires?|minimum|must have|rule)\b/i;
const DRAFT_RE = /\b(draft|proposed|superseded|outdated|old version)\b/i;
const MESSAGE_RE = /\b(whatsapp|chat|message|heard|rumou?r|dm|text(ed)?|friend)\b/i;

/** Deterministic best guess without any model: one policy doc plus one record. */
export function fallbackAnswer(docs: Doc[]): Answer {
  const policy =
    docs.find((d) => POLICY_RE.test(d.text) && !DRAFT_RE.test(d.text)) ?? docs.find((d) => POLICY_RE.test(d.text)) ?? docs[0];
  const record = docs.find((d) => d.id !== policy.id && !POLICY_RE.test(d.text) && !MESSAGE_RE.test(d.text) && /\d/.test(d.text));
  return { decision: 'insufficient_info', evidence: record ? [policy.id, record.id] : [policy.id] };
}

/** Last gate: always 1-5 distinct ids that exist in the input, and a legal decision. */
export function validateAnswer(a: Partial<Answer> | null | undefined, docs: Doc[]): { answer: Answer; repaired: boolean } {
  const ids = new Set(docs.map((d) => d.id));
  let repaired = false;
  let decision = a?.decision as Decision;
  if (!DECISIONS.includes(decision)) {
    decision = 'insufficient_info';
    repaired = true;
  }
  const raw = Array.isArray(a?.evidence) ? a!.evidence.map((x) => String(x).trim()) : [];
  const evidence = [...new Set(raw.filter((id) => ids.has(id)))].slice(0, 5);
  if (evidence.length !== raw.length) repaired = true;
  if (evidence.length === 0) {
    const fb = fallbackAnswer(docs);
    return { answer: { decision: a?.decision && DECISIONS.includes(a.decision) ? decision : fb.decision, evidence: fb.evidence }, repaired: true };
  }
  return { answer: { decision, evidence }, repaired };
}
