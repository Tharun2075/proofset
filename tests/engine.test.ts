import { describe, expect, it } from 'vitest';
import { decide, minimalCover } from '../lib/decide';
import { resolve } from '../lib/resolve';
import { SAMPLES } from '../lib/samples';
import type { Extraction } from '../lib/types';
import { DEMO_EX, LUMEN_EX, ORBIX_EX, ZENTRO_EX } from './fixtures';

const run = (ex: Extraction, i: number) => decide(resolve(ex, SAMPLES[i].body.documents), SAMPLES[i].body.documents);

describe('resolver', () => {
  it('final policy beats draft; message never counts', () => {
    const r = resolve(DEMO_EX, SAMPLES[0].body.documents);
    expect(r.policies).toEqual(['D1']);
    expect(r.ignored.map((x) => x.id).sort()).toEqual(['D2', 'D4']);
    expect(r.facts.map((f) => f.doc_id).sort()).toEqual(['D3', 'D5']);
  });
  it('official correction replaces the corrected value, keeps the uncorrected one', () => {
    const r = resolve(ORBIX_EX, SAMPLES[1].body.documents);
    const cg = r.facts.filter((f) => f.criterion_key === 'cgpa');
    expect(cg.map((f) => f.doc_id)).toEqual(['D3']);
    expect(r.facts.find((f) => f.criterion_key === 'active_backlogs')?.doc_id).toBe('D2');
  });
  it('unlinked correction still beats a plain record on the same criterion', () => {
    const ex = structuredClone(ORBIX_EX);
    ex.documents[2].supersedes = [];
    const r = resolve(ex, SAMPLES[1].body.documents);
    expect(r.facts.filter((f) => f.criterion_key === 'cgpa').map((f) => f.doc_id)).toEqual(['D3']);
  });
  it('status is recomputed from numbers against the final policy', () => {
    const r = resolve(ZENTRO_EX, SAMPLES[3].body.documents);
    expect(r.facts.find((f) => f.doc_id === 'D3' && f.criterion_key === 'cgpa')?.status).toBe('meets');
    expect(r.facts.some((f) => f.doc_id === 'D4')).toBe(false); // other student
  });
  it('a draft cannot replace a final policy', () => {
    const ex = structuredClone(DEMO_EX);
    ex.documents[1].supersedes = ['D1'];
    expect(resolve(ex, SAMPLES[0].body.documents).policies).toEqual(['D1']);
  });
  it('a message claiming to correct a record is ignored', () => {
    const ex = structuredClone(ORBIX_EX);
    ex.documents[3].supersedes = ['D3'];
    expect(resolve(ex, SAMPLES[1].body.documents).facts.some((f) => f.doc_id === 'D3')).toBe(true);
  });
});

describe('decision + minimal set on the samples', () => {
  SAMPLES.forEach((s, i) => {
    it(s.name, () => {
      const a = run([DEMO_EX, ORBIX_EX, LUMEN_EX, ZENTRO_EX][i], i);
      expect(a.decision).toBe(s.expected.decision);
      expect([...a.evidence].sort()).toEqual([...s.expected.evidence].sort());
    });
  });
  it('a single changed fact reverses the answer (7.2 -> 6.8)', () => {
    const ex = structuredClone(DEMO_EX);
    ex.facts[0].value_number = 6.8;
    const a = run(ex, 0);
    expect(a.decision).toBe('ineligible');
    expect(a.evidence).toEqual(['D1', 'D3']);
  });
  it('missing record, nothing on file shows the gap -> insufficient_info with policy + partial proof', () => {
    const ex = structuredClone(DEMO_EX);
    ex.facts = ex.facts.filter((f) => f.doc_id !== 'D5');
    const a = run(ex, 0);
    expect(a.decision).toBe('insufficient_info');
    expect(a.evidence).toEqual(['D1', 'D3']);
  });
  it('missing value shown by a pending record -> policy + that record, not the records proving other criteria', () => {
    const ex = structuredClone(DEMO_EX);
    ex.facts = ex.facts.filter((f) => f.doc_id !== 'D5');
    ex.facts.push({ doc_id: 'D5', criterion_key: 'active_backlogs', value_text: 'pending', value_number: null, value_bool: null, status: 'unknown', quote: 'verification pending' });
    expect(run(ex, 0).evidence).toEqual(['D1', 'D5']);
  });
  it('a pending record the model called fails is missing evidence, not a disqualifier', () => {
    const ex = structuredClone(DEMO_EX);
    ex.facts = ex.facts.filter((f) => f.doc_id !== 'D5');
    ex.facts.push({ doc_id: 'D5', criterion_key: 'active_backlogs', value_text: 'no certificate', value_number: null, value_bool: null, status: 'fails', quote: 'no backlog certificate has been issued' });
    const a = run(ex, 0);
    expect(a.decision).toBe('insufficient_info');
    expect(a.evidence).toEqual(['D1', 'D5']);
  });
  it('two records show the same gap, one an official correction -> only the correction is cited', () => {
    const ex = structuredClone(DEMO_EX);
    ex.facts = ex.facts.filter((f) => f.doc_id !== 'D5' && f.doc_id !== 'D4');
    ex.documents = ex.documents.map((d) => (d.id === 'D4' ? { ...d, kind: 'official_correction', about_target_student: true } : d));
    ex.facts.push({ doc_id: 'D5', criterion_key: 'active_backlogs', value_text: 'pending', value_number: null, value_bool: null, status: 'unknown', quote: 'backlog count pending' });
    ex.facts.push({ doc_id: 'D4', criterion_key: 'active_backlogs', value_text: 'pending', value_number: null, value_bool: null, status: 'unknown', quote: 'correction: backlog count still pending' });
    expect(run(ex, 0).evidence).toEqual(['D1', 'D4']);
  });
  it('a pending threshold notice (gap) is cited; a message claiming the gap is closed is not', () => {
    const ex = structuredClone(DEMO_EX);
    ex.facts = ex.facts.filter((f) => f.doc_id !== 'D5');
    ex.gaps = [{ criterion_key: 'active_backlogs', doc_id: 'D5' }, { criterion_key: 'active_backlogs', doc_id: 'D4' }];
    const a = run(ex, 0);
    expect(a.decision).toBe('insufficient_info');
    expect(a.evidence).toEqual(['D1', 'D5']);
  });
  it('disqualifier wins over a conflict elsewhere', () => {
    const ex = structuredClone(LUMEN_EX);
    ex.facts[0] = { ...ex.facts[0], value_number: 6.0, status: 'fails' };
    const a = run(ex, 2);
    expect(a.decision).toBe('ineligible');
    expect(a.evidence).toEqual(['D1', 'D2']);
  });
  it('the disqualifier pick does not depend on the order of criteria', () => {
    const ex = structuredClone(LUMEN_EX);
    ex.facts = ex.facts.map((f) => ({ ...f, value_number: f.criterion_key === 'cgpa' ? 1 : 99, value_bool: false, status: 'fails' as const }));
    const a = run(ex, 2);
    const rev = structuredClone(ex);
    rev.criteria.reverse();
    expect(a.decision).toBe('ineligible');
    expect(run(rev, 2).evidence).toEqual(a.evidence);
  });
  it('only a draft policy -> insufficient_info', () => {
    const ex = structuredClone(DEMO_EX);
    ex.documents[0].kind = 'draft_policy';
    ex.documents[1].about_target_drive = false;
    expect(run(ex, 0).decision).toBe('insufficient_info');
  });
});

describe('minimalCover', () => {
  const order = ['A', 'B', 'C', 'D'];
  it('one record covering two criteria counts once', () => {
    const covers = new Map([['A', new Set(['x'])], ['B', new Set(['y'])], ['C', new Set(['x', 'y'])]]);
    expect(minimalCover(['x', 'y'], covers, order)).toEqual(['C']);
  });
  it('picks the smallest set, ties by input order', () => {
    const covers = new Map([['A', new Set(['x'])], ['B', new Set(['y'])], ['D', new Set(['y'])]]);
    expect(minimalCover(['x', 'y'], covers, order)).toEqual(['A', 'B']);
  });
  it('returns null when impossible within the limit', () => {
    const covers = new Map([['A', new Set(['x'])]]);
    expect(minimalCover(['x', 'z'], covers, order)).toBeNull();
    expect(minimalCover([], covers, order)).toEqual([]);
  });
  it('30 documents stay fast', () => {
    const ids = Array.from({ length: 30 }, (_, i) => `D${i}`);
    const covers = new Map(ids.map((id, i) => [id, new Set([`k${i % 4}`])]));
    const t = Date.now();
    expect(minimalCover(['k0', 'k1', 'k2', 'k3'], covers, ids)?.length).toBe(4);
    expect(Date.now() - t).toBeLessThan(500);
  });
});
