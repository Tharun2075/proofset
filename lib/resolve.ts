import type { Criterion, Doc, ExtractedDoc, Extraction, Fact, Ignored } from './types';

export interface Resolved {
  /** governing policy ids (normally one) */
  policies: string[];
  /** true when only a draft policy exists, so no rule is proven */
  policyUnproven: boolean;
  criteria: Criterion[];
  /** facts from documents that may count as proof, status recomputed */
  facts: Fact[];
  ignored: Ignored[];
}

const POLICY_KINDS = new Set(['final_policy', 'draft_policy']);
const RECORD_KINDS = new Set(['official_record', 'official_correction']);

/** Recompute meets/fails from numbers when we can; keep the model's call otherwise. */
export function judgeFact(f: Fact, c: Criterion | undefined): Fact['status'] {
  if (!c) return f.status;
  const t = c.threshold;
  const v = f.value_number;
  if (t !== null && v !== null && Number.isFinite(v)) {
    switch (c.op) {
      case 'gte': return v >= t ? 'meets' : 'fails';
      case 'gt': return v > t ? 'meets' : 'fails';
      case 'lte': return v <= t ? 'meets' : 'fails';
      case 'lt': return v < t ? 'meets' : 'fails';
      case 'eq': return v === t ? 'meets' : 'fails';
    }
  }
  if (f.value_bool !== null) {
    if (c.op === 'true') return f.value_bool ? 'meets' : 'fails';
    if (c.op === 'false') return f.value_bool ? 'fails' : 'meets';
  }
  return f.status;
}

/** Turn the extractor's description into proof-eligible facts. All authority rules live here, in code. */
export function resolve(ex: Extraction, docs: Doc[]): Resolved {
  const ids = new Set(docs.map((d) => d.id));
  const meta = new Map<string, ExtractedDoc>();
  for (const d of ex.documents) if (ids.has(d.id) && !meta.has(d.id)) meta.set(d.id, d);
  const ignored = new Map<string, string>();
  const ignore = (id: string, why: string) => {
    if (!ignored.has(id)) ignored.set(id, why);
  };

  // 1. explicit supersession (final over draft, correction over corrected record)
  const fullySuperseded = new Map<string, string>(); // old id -> new id
  const partlySuperseded = new Map<string, string[]>(); // old id -> correction ids
  for (const d of meta.values()) {
    for (const old of d.supersedes) {
      if (!ids.has(old) || old === d.id) continue;
      const oldKind = meta.get(old)?.kind;
      if (d.kind === 'unofficial_message' || d.kind === 'other') continue; // a message cannot replace anything
      if (d.kind === 'draft_policy' && oldKind === 'final_policy') continue; // a draft cannot replace a final
      if (d.kind === 'official_correction' && d.supersede_scope === 'partial') {
        partlySuperseded.set(old, [...(partlySuperseded.get(old) ?? []), d.id]);
      } else {
        fullySuperseded.set(old, d.id);
      }
    }
  }

  // 2. governing policy
  const policyDocs = [...meta.values()].filter((d) => POLICY_KINDS.has(d.kind) && d.about_target_drive);
  const live = policyDocs.filter((d) => !fullySuperseded.has(d.id));
  const finals = live.filter((d) => d.kind === 'final_policy');
  let policies: string[];
  let policyUnproven = false;
  if (finals.length > 0) {
    policies = finals.map((d) => d.id);
    for (const d of live) if (d.kind === 'draft_policy') ignore(d.id, `draft policy, replaced by final policy ${policies[0]}`);
  } else {
    policies = live.map((d) => d.id);
    policyUnproven = true;
  }
  for (const d of policyDocs) {
    const by = fullySuperseded.get(d.id);
    if (by) ignore(d.id, `${d.kind === 'draft_policy' ? 'draft' : 'earlier'} policy, replaced by ${by}`);
  }
  for (const d of meta.values()) {
    if (POLICY_KINDS.has(d.kind) && !d.about_target_drive) ignore(d.id, 'policy for a different drive');
  }

  const criteria = ex.criteria.filter((c) => policies.includes(c.policy_doc));
  // de-duplicate criteria keys (two finals restating the same rule)
  const seenKey = new Set<string>();
  const uniqCriteria = criteria.filter((c) => !seenKey.has(c.key) && seenKey.add(c.key));
  const byKey = new Map(uniqCriteria.map((c) => [c.key, c]));

  // 3. which documents may prove a student fact
  for (const d of meta.values()) {
    if (POLICY_KINDS.has(d.kind)) continue;
    if (d.kind === 'unofficial_message') ignore(d.id, 'unofficial message: not proof');
    else if (d.kind === 'other') ignore(d.id, 'not an official record for this question');
    else if (!d.about_target_student) ignore(d.id, 'about a different student');
    else if (fullySuperseded.has(d.id)) ignore(d.id, `corrected by ${fullySuperseded.get(d.id)}`);
  }

  // correction coverage per criterion, for partial corrections and unlinked ones
  const correctionKeys = new Map<string, Set<string>>(); // criterion -> correction ids that state it
  for (const f of ex.facts) {
    const m = meta.get(f.doc_id);
    if (m?.kind === 'official_correction' && m.about_target_student && !ignored.has(f.doc_id)) {
      if (!correctionKeys.has(f.criterion_key)) correctionKeys.set(f.criterion_key, new Set());
      correctionKeys.get(f.criterion_key)!.add(f.doc_id);
    }
  }

  const facts: Fact[] = [];
  for (const f of ex.facts) {
    const m = meta.get(f.doc_id);
    if (!m || !RECORD_KINDS.has(m.kind) || ignored.has(f.doc_id)) continue;
    if (!byKey.has(f.criterion_key)) continue;
    if (m.kind === 'official_record') {
      // a correction speaking to the same criterion replaces a plain record's value
      const corr = correctionKeys.get(f.criterion_key);
      const partial = partlySuperseded.get(f.doc_id);
      if (corr && corr.size > 0 && (!partial || partial.some((p) => corr.has(p)))) continue;
    }
    facts.push({ ...f, status: judgeFact(f, byKey.get(f.criterion_key)) });
  }

  // records whose facts all got replaced and that prove nothing now
  const usable = new Set(facts.map((f) => f.doc_id));
  for (const d of meta.values()) {
    if (RECORD_KINDS.has(d.kind) && !ignored.has(d.id) && !usable.has(d.id) && d.about_target_student) {
      const corr = partlySuperseded.get(d.id);
      if (corr) ignore(d.id, `relevant values corrected by ${corr.join(', ')}`);
      else if (ex.facts.some((f) => f.doc_id === d.id && correctionKeys.has(f.criterion_key))) {
        ignore(d.id, `value replaced by official correction ${[...correctionKeys.get(ex.facts.find((f) => f.doc_id === d.id && correctionKeys.has(f.criterion_key))!.criterion_key)!].join(', ')}`);
      }
    }
  }

  return {
    policies,
    policyUnproven,
    criteria: uniqCriteria,
    facts,
    ignored: [...ignored].map(([id, reason]) => ({ id, reason })),
  };
}
