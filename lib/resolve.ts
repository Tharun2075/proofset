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
  /** record id -> notices that withdrew a correction of it, so its own value stands again (cite with it) */
  restoredBy: Record<string, string[]>;
  /** criterion key -> official documents that show its value or threshold is pending / not on file */
  gaps: Record<string, string[]>;
  /** the student the question asks about (as extracted) */
  student?: string;
  /** live official records about the target student (may link a name to a roll / id) */
  records?: string[];
}

/** a fact that actually states a value (not just "remains as issued") */
const valued = (f: Fact) => f.value_number !== null || f.value_bool !== null || f.status !== 'unknown';

/** A value on a CGPA scale (up to 10) compared with a percentage threshold, or the reverse, proves nothing. */
const SCALE_WORDS = /cgpa|gpa|percent|%|aggregate|marks/i;
export function unitMismatch(f: Fact, c: Criterion | undefined): boolean {
  if (!c || c.threshold === null || f.value_number === null) return false;
  if (!SCALE_WORDS.test(`${c.key} ${c.description} ${f.value_text} ${f.quote}`)) return false;
  const t = c.threshold, v = f.value_number;
  const small = (x: number) => x > 0 && x <= 10;
  const pct = (x: number) => x > 10 && x <= 100;
  return (small(t) && pct(v)) || (pct(t) && small(v));
}

/** words that say a value or threshold is not there yet */
const PENDING = /pending|withheld|not (yet )?(been )?(issued|on file|available|received|released|declared|placed)|awaited|no (official )?[\w -]{0,40}(certificate|count|percentage|value|result|record|level|cut-?off|threshold)[\w ]{0,20}(issued|on file|available)|unverified|under (review|verification)/i;

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MON = '(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?';
const DATE_RES: [RegExp, (m: RegExpMatchArray) => [number, number, number]][] = [
  [/^(\d{4})-(\d{1,2})-(\d{1,2})/, (m) => [+m[1], +m[2], +m[3]]],
  [/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})/, (m) => [+m[3], +m[2], +m[1]]], // Indian dd.mm.yyyy
  [new RegExp(`^(\\d{1,2})(?:st|nd|rd|th)?(?: of)? ${MON},?(?: (\\d{4}))?`, 'i'), (m) => [+(m[3] ?? 0), MONTHS.indexOf(m[2].toLowerCase()) + 1, +m[1]]],
  [new RegExp(`^${MON} (\\d{1,2})(?:st|nd|rd|th)?,?(?: (\\d{4}))?`, 'i'), (m) => [+(m[3] ?? 0), MONTHS.indexOf(m[1].toLowerCase()) + 1, +m[2]]],
];
/** The document's own date: the date right after "dated", "issued (on)", "Date:". Undated -> null (never a date it merely mentions). */
// "<doc> to / of / for the transcript dated X", "this corrects the record dated X": X is the other record's date
const OTHER_REF = /\b(?:(?:to|of|for|in|on|against|regarding|re)\s+(?:the|its|their|his|her|your|this|that)|correct(?:s|ing)?|amend(?:s|ing)?|replac(?:es|ing)|supersed(?:es|ing)|revis(?:es|ing)|withdraw(?:s|ing)?|cancel(?:s|ling)?)\b/i;
export function ownDate(text: string): { y: number; v: number } | null {
  const at = /\b(?:dated|issued(?: on)?|date[d:]?:?)\s+/gi;
  for (const m of text.matchAll(at)) {
    // only the doc's own header / opening clause: skip a date that belongs to a record this one refers to
    const clause = text.slice(0, m.index!).split(/[.;!?](?:\s|$)|\n/).pop() ?? '';
    if (OTHER_REF.test(clause)) continue;
    const rest = text.slice(m.index! + m[0].length, m.index! + m[0].length + 40);
    for (const [re, f] of DATE_RES) {
      const d = rest.match(re);
      if (!d) continue;
      const [y, mo, day] = f(d);
      if (mo >= 1 && mo <= 12 && day >= 1 && day <= 31) return { y, v: y * 10000 + mo * 100 + day };
    }
  }
  return null;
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
    else if (fullySuperseded.has(d.id)) {
      // stays usable when the correction that replaced it was itself withdrawn by a notice with no new value
      const by = fullySuperseded.get(d.id)!;
      const withdrawn = meta.get(by)?.kind === 'official_correction' &&
        [...meta.values()].some((w) => w.supersedes.includes(by) && RECORD_KINDS.has(w.kind) && !ex.facts.some((f) => f.doc_id === w.id && valued(f)));
      if (!withdrawn) ignore(d.id, `corrected by ${by}`);
    }
  }

  // supersession chains: who replaces whom (allowed superseders only)
  const supBy = new Map<string, { id: string; full: boolean }[]>(); // old id -> newer docs
  for (const d of meta.values()) {
    if (d.kind === 'unofficial_message' || d.kind === 'other') continue;
    for (const old of d.supersedes) {
      if (!ids.has(old) || old === d.id) continue;
      if (d.kind === 'draft_policy' && meta.get(old)?.kind === 'final_policy') continue;
      supBy.set(old, [...(supBy.get(old) ?? []), { id: d.id, full: !(d.kind === 'official_correction' && d.supersede_scope === 'partial') }]);
    }
  }
  const states = (id: string, k: string) => ex.facts.some((f) => f.doc_id === id && f.criterion_key === k && valued(f));
  const noFacts = (id: string) => !ex.facts.some((f) => f.doc_id === id && valued(f));
  const isCorr = (id: string) => meta.get(id)?.kind === 'official_correction';
  // a notice that replaces a correction and states no value withdraws it (the record it corrected stands again)
  const withdrawers = (id: string) => (isCorr(id) ? (supBy.get(id) ?? []).filter((w) => noFacts(w.id)).map((w) => w.id) : []);
  /** does newer doc z (which supersedes x) take away x's value on k? */
  const takesAway = (z: { id: string; full: boolean }, x: string, k: string, depth = 0): boolean => {
    if (depth > 8) return true;
    const later = supBy.get(z.id) ?? [];
    if (later.some((w) => states(w.id, k))) return true; // a newer correction re-states k
    if (withdrawers(z.id).length) return false; // z itself was withdrawn
    if (later.some((w) => w.full && takesAway(w, z.id, k, depth + 1))) return true;
    return states(z.id, k) || z.full || (noFacts(z.id) && isCorr(x));
  };
  // "An official correction replaces the earlier record": several dated corrections of the same record on the same
  // criterion are a sequence, not a conflict. The newest replaces the older ones. Fires only when all are dated
  // (same year style) and one is strictly newest; corrections of different records never compete.
  const outdated = new Set<string>(); // `${doc}|${key}`
  const text = new Map(docs.map((d) => [d.id, d.text]));
  const plainRecords = (k: string) => [...meta.values()].filter((d) => d.kind === 'official_record' && d.about_target_student && states(d.id, k));
  const corrGroups = new Map<string, string[]>(); // key|base -> correction ids
  for (const f of ex.facts) {
    const m = meta.get(f.doc_id);
    if (m?.kind !== 'official_correction' || !m.about_target_student || !valued(f)) continue;
    const base = m.supersedes.filter((o) => ids.has(o) && o !== m.id).sort().join(',');
    const g = `${f.criterion_key}|${base}`;
    if (!corrGroups.get(g)?.includes(m.id)) corrGroups.set(g, [...(corrGroups.get(g) ?? []), m.id]);
  }
  for (const [g, cs] of corrGroups) {
    if (cs.length < 2) continue;
    if (cs.some((id) => withdrawers(id).length)) continue; // a withdrawn member: the withdrawal rules decide, not dates
    const [k, base] = g.split('|');
    if (!base && plainRecords(k).length !== 1) continue; // unlinked: only when there is one record they can correct
    const dated = cs.map((id) => ({ id, d: ownDate(text.get(id) ?? '') }));
    if (dated.some((x) => !x.d) || new Set(dated.map((x) => x.d!.y > 0)).size > 1) continue;
    dated.sort((a, b) => b.d!.v - a.d!.v);
    if (dated[0].d!.v === dated[1].d!.v) continue;
    for (const x of dated.slice(1)) outdated.add(`${x.id}|${k}`);
  }
  const dead = (x: string, k: string) => outdated.has(`${x}|${k}`) || (supBy.get(x) ?? []).some((z) => takesAway(z, x, k));
  const restoredBy: Record<string, string[]> = {};
  for (const [x, zs] of supBy) {
    const w = zs.flatMap((z) => withdrawers(z.id));
    if (w.length && RECORD_KINDS.has(meta.get(x)?.kind ?? '')) restoredBy[x] = [...new Set(w)];
  }

  // live corrections per criterion (for corrections that do not name their target)
  const correctionKeys = new Map<string, Set<string>>(); // criterion -> correction ids that state it
  for (const f of ex.facts) {
    const m = meta.get(f.doc_id);
    if (m?.kind === 'official_correction' && m.about_target_student && !ignored.has(f.doc_id) && !dead(f.doc_id, f.criterion_key)) {
      if (!correctionKeys.has(f.criterion_key)) correctionKeys.set(f.criterion_key, new Set());
      correctionKeys.get(f.criterion_key)!.add(f.doc_id);
    }
  }

  const facts: Fact[] = [];
  const replaced = new Map<string, string>(); // record id -> why its values are gone
  for (const f of ex.facts) {
    const m = meta.get(f.doc_id);
    if (!m || !RECORD_KINDS.has(m.kind) || ignored.has(f.doc_id)) continue;
    const c = byKey.get(f.criterion_key);
    if (!c) continue;
    if (unitMismatch(f, c)) continue; // e.g. a CGPA read against a percentage rule
    if (dead(f.doc_id, f.criterion_key)) {
      replaced.set(f.doc_id, outdated.has(`${f.doc_id}|${f.criterion_key}`) ? 'replaced by a newer official correction of the same record' : `relevant values corrected by ${(supBy.get(f.doc_id) ?? []).map((z) => z.id).join(', ')}`);
      continue;
    }
    if (m.kind === 'official_record' && !supBy.has(f.doc_id)) {
      // an unlinked correction speaking to the same criterion replaces a plain record's value
      const corr = correctionKeys.get(f.criterion_key);
      if (corr && corr.size > 0) {
        replaced.set(f.doc_id, `value replaced by official correction ${[...corr].join(', ')}`);
        continue;
      }
    }
    // "pending / withheld / not issued" with no value proves neither way: missing evidence, not a disqualifier
    const pendingOnly = f.value_number === null && f.value_bool === null && PENDING.test(`${f.value_text} ${f.quote}`);
    facts.push({ ...f, status: pendingOnly ? 'unknown' : judgeFact(f, c) });
  }

  // records whose facts all got replaced and that prove nothing now
  const usable = new Set(facts.map((f) => f.doc_id));
  for (const d of meta.values()) {
    if (RECORD_KINDS.has(d.kind) && !ignored.has(d.id) && !usable.has(d.id) && d.about_target_student) {
      const why = replaced.get(d.id);
      if (why) ignore(d.id, why);
      else if (withdrawers(d.id).length) ignore(d.id, `withdrawn by ${withdrawers(d.id).join(', ')}`);
    }
  }

  // documents that show a gap (pending / withheld / not on file): never messages, drafts, other students, replaced records
  const gaps: Record<string, string[]> = {};
  const gapFacts = [
    ...(ex.gaps ?? []),
    ...ex.facts.filter((f) => f.value_number === null && f.value_bool === null && PENDING.test(`${f.value_text} ${f.quote}`)),
  ];
  for (const g of gapFacts) {
    const m = meta.get(g.doc_id);
    if (!m || !byKey.has(g.criterion_key)) continue;
    if (m.kind === 'unofficial_message' || m.kind === 'draft_policy' || policies.includes(m.id)) continue;
    if (RECORD_KINDS.has(m.kind) && !m.about_target_student) continue;
    if (fullySuperseded.has(m.id)) continue;
    gaps[g.criterion_key] = [...new Set([...(gaps[g.criterion_key] ?? []), m.id])];
  }
  // "An official correction replaces the earlier record": when a correction also shows the gap, it alone shows it
  for (const k of Object.keys(gaps)) {
    const corr = gaps[k].filter((id) => meta.get(id)?.kind === 'official_correction');
    if (corr.length) gaps[k] = corr;
  }

  return {
    policies,
    policyUnproven,
    gaps,
    criteria: uniqCriteria,
    facts,
    ignored: [...ignored].map(([id, reason]) => ({ id, reason })),
    restoredBy,
    student: ex.target_student,
    records: [...meta.values()].filter((d) => RECORD_KINDS.has(d.kind) && d.about_target_student && !ignored.has(d.id)).map((d) => d.id),
  };
}
