import { describe, expect, it } from 'vitest';
import { decide } from '../lib/decide';
import { normalizeInput } from '../lib/normalize';
import { resolve } from '../lib/resolve';
import { SAMPLES } from '../lib/samples';
import { score } from '../scripts/score';
import { DEMO_EX } from './fixtures';

const demo = SAMPLES[0];

describe('statement demo (Nexa / Asha)', () => {
  it('returns eligible with exactly {D1, D3, D5} and scores 100', () => {
    const input = normalizeInput(demo.body);
    const a = decide(resolve(DEMO_EX, input.docs), input.docs);
    expect(a.decision).toBe('eligible');
    expect([...a.evidence].sort()).toEqual(['D1', 'D3', 'D5']);
    expect(score(a, { decision: 'eligible', evidenceSets: [['D1', 'D3', 'D5']] }, input.docs.map((d) => d.id))).toBe(100);
  });

  it.skipIf(!process.env.ANTHROPIC_API_KEY || !process.env.PROOFSET_LIVE)('live end to end with the real models', async () => {
    const { runCase } = await import('../lib/engine');
    const r = await runCase(normalizeInput(demo.body));
    expect(r.decision).toBe('eligible');
    expect([...r.evidence].sort()).toEqual(['D1', 'D3', 'D5']);
  });
});
