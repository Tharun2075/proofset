import { describe, expect, it } from 'vitest';
import { parseRecords } from '../app/records';

describe('paste-records parser', () => {
  it('reads one "D1: text" record per line and joins continuation lines', () => {
    expect(parseRecords('D1: Final policy: CGPA at least 7.0.\nD2: Transcript: CGPA 7.2\n  issued 2026-11-03.\n\nd3) Chat: rumour')).toEqual([
      { id: 'D1', text: 'Final policy: CGPA at least 7.0.' },
      { id: 'D2', text: 'Transcript: CGPA 7.2 issued 2026-11-03.' },
      { id: 'D3', text: 'Chat: rumour' },
    ]);
  });
  it('numbers blank-line separated records without IDs', () => {
    expect(parseRecords('Final policy:\nCGPA 7.0\n\nTranscript: 7.2')).toEqual([
      { id: 'D1', text: 'Final policy: CGPA 7.0' },
      { id: 'D2', text: 'Transcript: 7.2' },
    ]);
  });
  it('returns nothing for empty input', () => {
    expect(parseRecords('  \n\n')).toEqual([]);
  });
});
