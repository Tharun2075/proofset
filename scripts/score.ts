/**
 * Context War scoring, as published:
 *   correct decision = 40 points
 *   evidence points = 120 x matching IDs / (submitted ID count + expected ID count),
 *   using the best match among the accepted minimal evidence sets.
 *   Duplicate, unknown or missing IDs, or more than five, invalidate the response (0).
 */
export interface Expected {
  decision: string;
  /** every accepted minimal evidence set */
  evidenceSets: string[][];
}

export function isValid(evidence: unknown, knownIds: Iterable<string>): boolean {
  if (!Array.isArray(evidence) || evidence.length < 1 || evidence.length > 5) return false;
  const known = new Set(knownIds);
  const seen = new Set<string>();
  for (const id of evidence) {
    if (typeof id !== 'string' || !known.has(id) || seen.has(id)) return false;
    seen.add(id);
  }
  return true;
}

export function evidencePoints(submitted: string[], expected: string[]): number {
  const exp = new Set(expected);
  const match = submitted.filter((id) => exp.has(id)).length;
  return (120 * match) / (submitted.length + expected.length);
}

export function score(
  answer: { decision?: unknown; evidence?: unknown },
  expected: Expected,
  knownIds: Iterable<string>,
): number {
  const decisionOk = ['eligible', 'ineligible', 'insufficient_info'].includes(answer.decision as string);
  if (!decisionOk || !isValid(answer.evidence, knownIds)) return 0;
  const ev = answer.evidence as string[];
  const best = Math.max(...expected.evidenceSets.map((s) => evidencePoints(ev, s)));
  return (answer.decision === expected.decision ? 40 : 0) + best;
}

// CLI: tsx scripts/score.ts '<answer json>' '<expected json>' D1,D2,...
if (process.argv[1] && process.argv[1].endsWith('score.ts') && process.argv.length >= 5) {
  const a = JSON.parse(process.argv[2]);
  const e = JSON.parse(process.argv[3]);
  console.log(Math.round(score(a, e, process.argv[4].split(',')) * 100) / 100);
}
