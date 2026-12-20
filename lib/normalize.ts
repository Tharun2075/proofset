import type { CaseInput, Doc } from './types';

const CASE_KEYS = ['case_id', 'caseId', 'caseID', 'case', 'id', 'CaseId', 'case-id'];
const QUESTION_KEYS = ['question', 'query', 'prompt', 'q', 'ask', 'Question'];
const DOCS_KEYS = ['documents', 'docs', 'records', 'packet', 'Documents', 'items', 'evidence_pool', 'context'];
const DOC_ID_KEYS = ['id', 'doc_id', 'document_id', 'documentId', 'docId', 'key', 'ID', 'Id'];
const DOC_TEXT_KEYS = ['text', 'content', 'body', 'record', 'value', 'snippet', 'description'];

export class InputError extends Error {
  constructor(msg: string, readonly caseKey = 'case_id', readonly caseId = '') {
    super(msg);
  }
}

// real records are a few hundred chars; these caps bound model cost and keep the packet inside the context window
export const MAX_DOCS = 200;
export const MAX_DOC_CHARS = 8000;
export const MAX_PACKET_CHARS = 200_000;
const MAX_QUESTION_CHARS = 4000;

function pick(obj: Record<string, unknown>, keys: string[]): [string, unknown] | null {
  for (const k of keys) if (obj[k] !== undefined && obj[k] !== null) return [k, obj[k]];
  // case-insensitive second pass
  const lower = new Map(Object.keys(obj).map((k) => [k.toLowerCase(), k]));
  for (const k of keys) {
    const real = lower.get(k.toLowerCase());
    if (real && obj[real] !== undefined && obj[real] !== null) return [real, obj[real]];
  }
  return null;
}

function str(v: unknown): string {
  if (typeof v === 'string') return v;
  if (v === null || v === undefined) return '';
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  return JSON.stringify(v);
}

function docFrom(raw: unknown, fallbackId: string): Doc {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    return { id: fallbackId, text: str(raw) };
  }
  const obj = raw as Record<string, unknown>;
  const idHit = pick(obj, DOC_ID_KEYS);
  const id = idHit ? str(idHit[1]).trim() : fallbackId;
  const textHit = pick(obj, DOC_TEXT_KEYS);
  const lines: string[] = [];
  for (const [k, v] of Object.entries(obj)) {
    if (idHit && k === idHit[0]) continue;
    if (textHit && k === textHit[0]) continue;
    lines.push(`${k}: ${str(v)}`);
  }
  if (textHit) lines.push(str(textHit[1]));
  return { id: id || fallbackId, text: lines.join('\n') };
}

/** Accept every reasonable request shape and return one canonical case. */
export function normalizeInput(body: unknown): CaseInput {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    throw new InputError('body must be a JSON object');
  }
  const obj = body as Record<string, unknown>;
  const caseHit = pick(obj, CASE_KEYS);
  const qHit = pick(obj, QUESTION_KEYS);
  const dHit = pick(obj, DOCS_KEYS);
  let rawDocs: unknown = dHit ? dHit[1] : null;
  if (rawDocs === null) {
    // last resort: first array-valued field
    rawDocs = Object.values(obj).find((v) => Array.isArray(v)) ?? null;
  }
  if (typeof rawDocs === 'string') {
    try {
      rawDocs = JSON.parse(rawDocs);
    } catch {
      /* keep string */
    }
  }
  const docs: Doc[] = [];
  if (Array.isArray(rawDocs)) {
    rawDocs.forEach((d, i) => docs.push(docFrom(d, `D${i + 1}`)));
  } else if (rawDocs && typeof rawDocs === 'object') {
    for (const [k, v] of Object.entries(rawDocs as Record<string, unknown>)) {
      const d = docFrom(v, k);
      // the map key is the id unless the value names its own id
      const own = v && typeof v === 'object' && !Array.isArray(v) && pick(v as Record<string, unknown>, DOC_ID_KEYS);
      docs.push(own ? d : { id: k, text: d.text });
    }
  }
  // keep the first doc for each id (duplicate ids in the input would make our citations ambiguous)
  const seen = new Set<string>();
  const unique = docs.filter((d) => d.id && !seen.has(d.id) && seen.add(d.id));
  if (unique.length === 0) throw new InputError('no documents found (send documents: [{id, text}, ...])', caseHit ? caseHit[0] : 'case_id', caseHit ? str(caseHit[1]) : '');
  const kept = unique.slice(0, MAX_DOCS);
  const perDoc = Math.min(MAX_DOC_CHARS, Math.floor(MAX_PACKET_CHARS / kept.length));
  for (const d of kept) {
    if (d.text.length > perDoc) d.text = d.text.slice(0, perDoc) + ' [truncated]';
  }
  return {
    caseId: caseHit ? str(caseHit[1]) : '',
    caseKey: caseHit ? caseHit[0] : 'case_id',
    question: qHit ? str(qHit[1]).slice(0, MAX_QUESTION_CHARS) : '',
    docs: kept,
  };
}
