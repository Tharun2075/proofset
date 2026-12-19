import type { EngineAnswer } from './types';

/**
 * One or two plain sentences built from the engine trace (no model call):
 * the rule source, each criterion met / not met with its record id, and what was set aside and why.
 * Only shown with ?trace=1; the default API answer never carries it.
 */
const MAX_ASIDE = 3;

const tidy = (s: string) => s.trim().replace(/[.;:,\s]+$/g, '');
/** Mid-sentence use: "Minimum CGPA" -> "minimum CGPA", but never "CGPA" -> "cGPA". */
const lower = (s: string) => (/^[A-Z][a-z]/.test(s) ? s[0].toLowerCase() + s.slice(1) : s);
const ids = (a: string[]) => a.join(', ');

function criterionPhrase(c: EngineAnswer['criteria'][number]): string {
  const what = lower(tidy(c.description || c.key));
  if (c.state === 'met') return `${what} is met (${ids(c.meets)})`;
  if (c.state === 'failed') return `${what} is not met (${ids(c.fails)})`;
  if (c.state === 'conflict') return `${what} is in conflict (${ids(c.meets)} say met, ${ids(c.fails)} say not met)`;
  return `no record proves ${what}`;
}

export function explain(source: string | undefined, trace: EngineAnswer | undefined): string {
  if (source === 'cross' || source === 'tiebreak:cross') {
    return 'The second model’s answer was used, so the rule trace on this page is only the first reader’s view of the records.';
  }
  if (!trace) {
    return 'No rule trace is available for this answer, so the cited records are not explained step by step.';
  }
  const rules = trace.governing.length ? `the final policy ${ids(trace.governing)}` : 'no final policy';
  const crit = trace.criteria.length
    ? trace.criteria.map(criterionPhrase).join('; ')
    : 'no criteria were found';
  const first = `Rules come from ${rules}: ${crit}.`;
  if (trace.ignored.length === 0) return first;
  const shown = trace.ignored.slice(0, MAX_ASIDE).map((x) => `${x.id} (${tidy(x.reason)})`);
  const more = trace.ignored.length - shown.length;
  return `${first} Set aside: ${shown.join('; ')}${more > 0 ? `; and ${more} more` : ''}.`;
}
