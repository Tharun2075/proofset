import { crossCheck, tieBreak } from './crosscheck';
import { decide } from './decide';
import { extract } from './extract';
import { hasKey } from './llm';
import { resolve } from './resolve';
import type { Answer, CaseInput, EngineAnswer } from './types';
import { fallbackAnswer, validateAnswer } from './validate';

export const BUDGET_MS = Number(process.env.PROOFSET_BUDGET_MS || 23000);

export interface RunResult extends Answer {
  source: 'engine' | 'engine+agree' | 'tiebreak:engine' | 'tiebreak:cross' | 'cross' | 'fallback' | 'kill';
  trace?: EngineAnswer;
  cross?: Answer & { reasoning: string };
  disagreement?: string;
  errors: string[];
  ms: number;
}

function log(event: Record<string, unknown>) {
  // one JSON line per disagreement / error; no document text, no key
  console.log(JSON.stringify({ at: new Date().toISOString(), svc: 'proofset', ...event }));
}

export async function runCase(input: CaseInput): Promise<RunResult> {
  const t0 = Date.now();
  const left = () => BUDGET_MS - (Date.now() - t0);
  const errors: string[] = [];
  const done = (a: Answer, source: RunResult['source'], extra: Partial<RunResult> = {}): RunResult => {
    const { answer, repaired } = validateAnswer(a, input.docs);
    if (repaired) errors.push('validator repaired the answer');
    return { ...answer, source, errors, ms: Date.now() - t0, ...extra };
  };

  if (process.env.KILL === '1' || process.env.KILL === 'true' || !hasKey()) {
    return done(fallbackAnswer(input.docs), hasKey() ? 'kill' : 'fallback');
  }

  // extraction and the independent cross-check run side by side
  const callMs = Math.min(19000, left() - 4000);
  const [ex, cr] = await Promise.allSettled([extract(input, callMs), crossCheck(input, callMs)]);

  let engine: EngineAnswer | undefined;
  if (ex.status === 'fulfilled') {
    try {
      engine = decide(resolve(ex.value, input.docs), input.docs, input.question);
    } catch (e) {
      errors.push(`engine: ${(e as Error).message}`);
    }
  } else errors.push(`extract: ${(ex.reason as Error)?.message}`);
  const cross = cr.status === 'fulfilled' ? cr.value : undefined;
  if (cr.status === 'rejected') errors.push(`crosscheck: ${(cr.reason as Error)?.message}`);

  if (engine && engine.evidence.length === 0) {
    errors.push('engine produced no evidence');
  }
  if (!engine || engine.evidence.length === 0) {
    if (cross) return done(cross, 'cross', { cross, trace: engine });
    log({ event: 'fallback', case: input.caseId, errors });
    return done(fallbackAnswer(input.docs), 'fallback', { trace: engine });
  }
  if (!cross) return done(engine, 'engine', { trace: engine });
  if (cross.decision === engine.decision) return done(engine, 'engine+agree', { trace: engine, cross });

  const disagreement = `engine=${engine.decision}[${engine.evidence}] cross=${cross.decision}[${cross.evidence}]`;
  log({ event: 'disagreement', case: input.caseId, disagreement });
  if (left() < 2500) return done(engine, 'engine', { trace: engine, cross, disagreement });
  try {
    const w = await tieBreak(input, engine, cross, left() - 500);
    log({ event: 'tiebreak', case: input.caseId, winner: w === 'A' ? 'engine' : 'cross' });
    return w === 'A'
      ? done(engine, 'tiebreak:engine', { trace: engine, cross, disagreement })
      : done(cross, 'tiebreak:cross', { trace: engine, cross, disagreement });
  } catch (e) {
    errors.push(`tiebreak: ${(e as Error).message}`);
    return done(engine, 'engine', { trace: engine, cross, disagreement });
  }
}
