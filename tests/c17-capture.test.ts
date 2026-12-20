import { describe, expect, it, vi } from 'vitest';
import { CHUNK, MAX_CHUNKS, chunkBody, ipHash, logAnswer, logCapture } from '../lib/capture';

const body = (n: number) => Array.from({ length: n }, (_, i) => 'ab"\\é\n{}'[i % 8]).join('');

describe('capture chunker', () => {
  for (const n of [1, CHUNK, CHUNK + 1, 200_000]) {
    it(`round-trips ${n} chars`, () => {
      const raw = body(n);
      const { chunks, truncated } = chunkBody(raw);
      expect(truncated).toBe(false);
      expect(chunks.length).toBe(Math.ceil(n / CHUNK));
      expect(chunks.every((c) => c.length <= CHUNK)).toBe(true);
      expect(chunks.join('')).toBe(raw);
    });
  }
  it('300 KB body: caps at 80 chunks, flags truncated, prefix intact', () => {
    const raw = body(300_000);
    const { chunks, truncated } = chunkBody(raw);
    expect(truncated).toBe(true);
    expect(chunks.length).toBe(MAX_CHUNKS);
    expect(chunks.join('')).toBe(raw.slice(0, CHUNK * MAX_CHUNKS));
  });
  it('300 KB body round-trips with no cap', () => {
    const raw = body(300_000);
    expect(chunkBody(raw, CHUNK, Infinity).chunks.join('')).toBe(raw);
  });
  it('empty body: no chunks', () => expect(chunkBody('')).toEqual({ chunks: [], truncated: false }));
  it('log lines reassemble byte-identical through JSON', () => {
    const raw = body(7000);
    const spy = vi.spyOn(console, 'log').mockImplementation(() => {});
    logCapture('abcd1234', raw);
    logAnswer('abcd1234', '{"case_id":"X","decision":"eligible","evidence":["D1"]}', { ms: 5, ip: '1.2.3.4', ua: 'u'.repeat(100), status: 200, cached: false });
    logAnswer('abcd1234', 'not json', { ms: 5, ip: '1.2.3.4', ua: '', status: 200, cached: true });
    const lines = spy.mock.calls.map((c) => JSON.parse(c[0] as string));
    spy.mockRestore();
    const caps = lines.filter((l) => l.event === 'capture').sort((a, b) => a.seq - b.seq);
    expect(caps.length).toBe(3);
    expect(caps.every((c) => c.total === 3 && c.rid === 'abcd1234')).toBe(true);
    expect(caps.map((c) => c.chunk).join('')).toBe(raw);
    const ans = lines.filter((l) => l.event === 'answer');
    expect(ans[0]).toMatchObject({ case_id: 'X', decision: 'eligible', evidence: ['D1'], ipHash: ipHash('1.2.3.4') });
    expect(ans[0].ua.length).toBe(80);
    expect(ans[0].ipHash).toMatch(/^[0-9a-f]{12}$/);
    expect(ans[1].cached).toBe(true);
  });
});
