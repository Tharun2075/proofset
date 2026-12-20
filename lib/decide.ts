import type { CriterionTrace, EngineAnswer, Doc } from './types';
import type { Resolved } from './resolve';

export const MAX_IDS = 5;

/**
 * Smallest family of documents that covers every key. covers: doc id -> keys it proves.
 * Exhaustive by size (n <= 30 documents, need <= 4 records), ties broken by input order.
 */
export function minimalCover(keys: string[], covers: Map<string, Set<string>>, order: string[], limit = MAX_IDS): string[] | null {
  const need = new Set(keys);
  if (need.size === 0) return [];
  const cands = order.filter((id) => {
    const s = covers.get(id);
    return s && [...s].some((k) => need.has(k));
  });
  const n = cands.length;
  const pick: number[] = [];
  const tryK = (k: number, start: number): string[] | null => {
    if (pick.length === k) {
      const got = new Set<string>();
      for (const i of pick) for (const key of covers.get(cands[i])!) got.add(key);
      return [...need].every((key) => got.has(key)) ? pick.map((i) => cands[i]) : null;
    }
    for (let i = start; i < n; i++) {
      pick.push(i);
      const r = tryK(k, i + 1);
      pick.pop();
      if (r) return r;
    }
    return null;
  };
  for (let k = 1; k <= Math.min(limit, n); k++) {
    const r = tryK(k, 0);
    if (r) return r;
  }
  return null;
}

function uniq(ids: string[]): string[] {
  return [...new Set(ids)];
}

// statement: "the smallest set of records that proves your answer". Some records only prove their part together
// with another one, named in their own text; these companions are added (never past MAX_IDS).
const ADDENDUM = /\baddendum to the final\b/i;
const REMAIN_AS_DRAFT = /\bremain(?:s)?\s+(?:as\s+(?:stated\s+|set\s+out\s+)?in|unchanged\s+from)\s+the\s+draft\b/i;
const STOP = new Set(['least', 'most', 'must', 'have', 'with', 'than', 'zero', 'more', 'less', 'should', 'minimum', 'maximum', 'above', 'below', 'policy', 'drive', 'candidates', 'students', 'student', 'also']);
const words = (t: string) => new Set((t.toLowerCase().match(/[a-z][a-z]{3,}/g) ?? []).filter((w) => !STOP.has(w)));
const IDTOK = /\b(?=[A-Za-z0-9-]*\d)(?=[A-Za-z0-9-]*[A-Za-z])[A-Za-z0-9][A-Za-z0-9-]{3,}\b/g;
// ordinals (10th, 21st) and dates (10-Nov-2026, Nov-2026, 3rd-Dec) are not roll numbers or ids
const MONTH = /^(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*$/i;
const dateish = (tok: string) => tok.split('-').every((p) => /^\d+(st|nd|rd|th)?$/i.test(p) || MONTH.test(p));
const idTokens = (t: string) => (t.match(IDTOK) ?? []).filter((k) => !dateish(k));

export function companions(ids: string[], traces: CriterionTrace[], r: Resolved, docs: Doc[], question = ''): string[] {
  const text = new Map(docs.map((d) => [d.id, d.text]));
  const add: string[] = [];
  for (const id of ids) {
    const t = text.get(id) ?? '';
    if (!r.policies.includes(id)) continue;
    // an addendum to the final policy only adds a rule: the final it amends is part of the proof
    if (ADDENDUM.test(t)) add.push(...r.policies.filter((p) => p !== id && !ADDENDUM.test(text.get(p) ?? '')));
    // "all other conditions remain as in the draft": a criterion the final does not restate is proven by the draft
    if (REMAIN_AS_DRAFT.test(t)) {
      const drafts = r.ignored.filter((g) => /^draft\b/.test(g.reason) && g.reason.includes(id)).map((g) => g.id);
      const own = words(t);
      for (const d of drafts) {
        const dw = words(text.get(d) ?? '');
        const inherited = traces.some((c) => c.policy_doc === id && [...words(c.description)].some((w) => dw.has(w) && !own.has(w)));
        if (inherited) add.push(d);
      }
    }
  }
  // a record that names the student only by roll / id proves nothing alone: add the official record linking
  // that id to the student's name (not needed when the question itself gives the id)
  const name = (r.student ?? '').trim().toLowerCase();
  if (name.length >= 3) {
    const named = (r.records ?? []).filter((id) => (text.get(id) ?? '').toLowerCase().includes(name));
    for (const id of ids) {
      if (r.policies.includes(id) || !(r.records ?? []).includes(id)) continue;
      const t = text.get(id) ?? '';
      if (t.toLowerCase().includes(name)) continue;
      const all = idTokens(t);
      // the record carries the id the question gives: the question itself links name and id
      if (all.some((k) => question.includes(k))) continue;
      const toks = all;
      if (!toks.length || [...ids, ...add].some((x) => named.includes(x) && toks.some((k) => (text.get(x) ?? '').includes(k)))) continue;
      const link = named.find((x) => toks.some((k) => (text.get(x) ?? '').includes(k)));
      if (link) add.push(link);
    }
  }
  return uniq(add.filter((x) => !ids.includes(x)));
}

export function decide(r: Resolved, docs: Doc[], question = ''): EngineAnswer {
  const order = docs.map((d) => d.id);
  const pos = new Map(order.map((id, i) => [id, i]));
  const byOrder = (a: string, b: string) => (pos.get(a) ?? 0) - (pos.get(b) ?? 0);

  const traces: CriterionTrace[] = r.criteria.map((c) => {
    const fs = r.facts.filter((f) => f.criterion_key === c.key);
    const meets = uniq(fs.filter((f) => f.status === 'meets').map((f) => f.doc_id)).sort(byOrder);
    const fails = uniq(fs.filter((f) => f.status === 'fails').map((f) => f.doc_id)).sort(byOrder);
    const state = fails.length && meets.length ? 'conflict' : fails.length ? 'failed' : meets.length ? 'met' : 'missing';
    return {
      key: c.key,
      description: c.description,
      policy_doc: c.policy_doc,
      state,
      meets,
      fails,
      quotes: fs.map((f) => ({ doc_id: f.doc_id, quote: f.quote, status: f.status })),
    };
  });

  const policy = r.policies.slice(0, 1);
  const base = { governing: r.policies, criteria: traces, ignored: r.ignored };
  // statement: "the smallest set of records that proves your answer": cite the final policy that states the rule
  // the answer rests on (an addendum adding a rule is that rule's proof); several rules -> each one's policy
  const rulesOf = (ts: CriterionTrace[]): string[] => {
    if (r.policyUnproven) return policy;
    const own = uniq(ts.map((t) => t.policy_doc).filter((id) => r.policies.includes(id))).sort(byOrder);
    return own.length ? own : policy;
  };

  if (policy.length === 0 || traces.length === 0) {
    const ev = policy.length ? policy : [];
    return { ...base, decision: 'insufficient_info', evidence: ev, why: 'No governing final policy with criteria was found.' };
  }

  // a proven disqualifier is enough (only when the rule itself is final)
  // earliest proof in document order, so the pick does not follow the model's criteria order
  const failed = traces.filter((t) => t.state === 'failed').sort((a, b) => byOrder(a.fails[0], b.fails[0]) || a.key.localeCompare(b.key));
  if (failed.length && !r.policyUnproven) {
    // several disqualifiers: cite the one that needs the fewest ids (an addendum rule or a restored record adds ids);
    // ties keep document order, so with equal sizes the earliest proof wins as before
    const cands = failed.flatMap((t) => t.fails.map((proof) => {
      const ev = uniq([...rulesOf([t]), proof, ...(r.restoredBy?.[proof] ?? [])]);
      return { t, proof, ev: [...ev, ...companions(ev, [t], r, docs, question)] };
    }));
    const { t, proof, ev } = cands.reduce((best, c) => (c.ev.length < best.ev.length ? c : best));
    const evidence = ev.slice(0, MAX_IDS);
    return {
      ...base,
      decision: 'ineligible',
      evidence,
      why: `One proven disqualifier is enough: ${t.description} fails per ${proof}. Nothing else is needed.`,
    };
  }

  const allMet = traces.every((t) => t.state === 'met');
  if (allMet && !r.policyUnproven) {
    const covers = new Map<string, Set<string>>();
    for (const t of traces) for (const id of t.meets) {
      if (!covers.has(id)) covers.set(id, new Set());
      covers.get(id)!.add(t.key);
    }
    // the policy documents themselves may already state a fact; they are in the set anyway
    const coverWith = (rules: string[]) => {
      const pre = new Set(rules.flatMap((id) => [...(covers.get(id) ?? [])]));
      const rest = traces.map((t) => t.key).filter((k) => !pre.has(k));
      return minimalCover(rest, covers, order, MAX_IDS - rules.length);
    };
    // every rule's policy when it fits in five ids; otherwise the main policy alone (never lose the decision to the cap)
    let rules = rulesOf(traces);
    let cover = coverWith(rules);
    if (!cover && rules.length > 1) cover = coverWith((rules = policy));
    if (cover) {
      const ev = uniq([...rules, ...cover, ...cover.flatMap((id) => r.restoredBy?.[id] ?? [])]).slice(0, MAX_IDS);
      const withC = [...ev, ...companions(ev, traces, r, docs, question)];
      const evidence = withC.length <= MAX_IDS ? withC : ev;
      return {
        ...base,
        decision: 'eligible',
        evidence,
        why: `Policy ${rules.join(" + ")} plus ${cover.length} record(s) prove all ${traces.length} criteria; no smaller set does.`,
      };
    }
  }

  // insufficient: show the policy plus what conflicts (or the partial proof we do have)
  const conflicts = traces.filter((t) => t.state === 'conflict');
  const missing = traces.filter((t) => t.state === 'missing');
  let extra: string[];
  let rules = policy;
  if (conflicts.length) {
    rules = rulesOf(conflicts);
    extra = uniq(conflicts.flatMap((t) => [t.meets[0], t.fails[0]]));
  } else {
    rules = rulesOf(missing);
    // statement: "flag missing evidence" with the smallest set that proves it: the rule plus the record(s)
    // that show the value or threshold is pending / not on file; records proving the other criteria prove nothing here
    const shows = new Set<string>();
    for (const t of missing) {
      for (const id of r.gaps?.[t.key] ?? []) shows.add(id);
    }
    extra = [...shows].sort(byOrder).slice(0, MAX_IDS - 1);
    // nothing on file shows the gap: fall back to the partial proof we do have (the rule plus the met records)
    if (extra.length === 0) {
      const met = traces.filter((t) => t.state === 'met');
      rules = rulesOf([...missing, ...met]);
      extra = uniq(met.map((t) => t.meets[0]));
    }
  }
  const evidence = uniq([...rules, ...extra]).slice(0, MAX_IDS);
  const why = r.policyUnproven
    ? 'Only a draft policy exists, so no rule is proven.'
    : conflicts.length
      ? `Records of equal authority conflict on ${conflicts.map((t) => t.key).join(', ')}.`
      : `No record proves ${missing.map((t) => t.key).join(', ')}.`;
  return { ...base, decision: 'insufficient_info', evidence, why };
}
