export type Doc = { id: string; text: string };

/** Paste mode: "D1: text" lines start a record (later lines join it); with no IDs, blank lines (or else lines) split records. */
export function parseRecords(raw: string): Doc[] {
  const lines = raw.replace(/\r/g, '').split('\n');
  const head = /^\s*([A-Za-z]{0,4}\d{1,4})\s*[:.)\]-]\s*(.*)$/;
  const docs: Doc[] = [];
  if (lines.some((l) => head.test(l))) {
    for (const l of lines) {
      const m = l.match(head);
      if (m) docs.push({ id: m[1].toUpperCase(), text: m[2].trim() });
      else if (l.trim() && docs.length) docs[docs.length - 1].text += ` ${l.trim()}`;
    }
  } else {
    const blocks = /\n\s*\n/.test(raw) ? raw.split(/\n\s*\n/) : lines;
    for (const b of blocks) if (b.trim()) docs.push({ id: `D${docs.length + 1}`, text: b.replace(/\s*\n\s*/g, ' ').trim() });
  }
  return docs.filter((d) => d.text);
}
