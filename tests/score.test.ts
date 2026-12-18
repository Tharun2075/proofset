import { describe, expect, it } from 'vitest';
import { score } from '../scripts/score';

const ids = ['D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7'];
const exp = { decision: 'eligible', evidenceSets: [['D1', 'D3', 'D5']] };

describe('published score formula', () => {
  it('statement demo: exact set = 100', () => {
    expect(score({ decision: 'eligible', evidence: ['D1', 'D3', 'D5'] }, exp, ids)).toBe(100);
  });
  it('statement demo: only D1 and D3 = 88', () => {
    expect(score({ decision: 'eligible', evidence: ['D1', 'D3'] }, exp, ids)).toBe(88);
  });
  it('statement demo: correct three plus two unrelated = 85', () => {
    expect(score({ decision: 'eligible', evidence: ['D1', 'D3', 'D5', 'D6', 'D7'] }, exp, ids)).toBe(85);
  });
  it('invalid evidence scores 0 (duplicate, unknown, empty, over five)', () => {
    expect(score({ decision: 'eligible', evidence: ['D1', 'D1'] }, exp, ids)).toBe(0);
    expect(score({ decision: 'eligible', evidence: ['D9'] }, exp, ids)).toBe(0);
    expect(score({ decision: 'eligible', evidence: [] }, exp, ids)).toBe(0);
    expect(score({ decision: 'eligible', evidence: ['D1', 'D2', 'D3', 'D4', 'D5', 'D6'] }, exp, ids)).toBe(0);
  });
  it('wrong decision keeps evidence points; best accepted set counts', () => {
    expect(score({ decision: 'ineligible', evidence: ['D1', 'D3', 'D5'] }, exp, ids)).toBe(60);
    const two = { decision: 'ineligible', evidenceSets: [['D1', 'D2'], ['D1', 'D4']] };
    expect(score({ decision: 'ineligible', evidence: ['D1', 'D4'] }, two, ids)).toBe(100);
  });
});
