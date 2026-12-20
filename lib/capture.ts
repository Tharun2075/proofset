import { createHash, randomBytes } from 'node:crypto';

// Log-only capture of each request and our answer into the Vercel runtime logs, for post-contest review.
// Never throws and never changes the answer: every entry point swallows its own errors.

export const CHUNK = 3000;
export const MAX_CHUNKS = 80;

export function chunkBody(raw: string, size = CHUNK, max = MAX_CHUNKS): { chunks: string[]; truncated: boolean } {
  const chunks: string[] = [];
  for (let i = 0; i < raw.length && chunks.length < max; i += size) chunks.push(raw.slice(i, i + size));
  return { chunks, truncated: raw.length > size * max };
}

export const newRid = () => randomBytes(4).toString('hex');
export const ipHash = (ip: string) => createHash('sha256').update(ip).digest('hex').slice(0, 12);

export function logCapture(rid: string, raw: string) {
  try {
    const { chunks, truncated } = chunkBody(raw);
    const total = chunks.length;
    chunks.forEach((chunk, seq) =>
      console.log(JSON.stringify({ svc: 'proofset', event: 'capture', rid, seq, total, chunk, ...(truncated && seq === total - 1 ? { truncated: true, bytes: raw.length } : {}) })),
    );
  } catch {
    /* log-only */
  }
}

export function logAnswer(rid: string, bodyText: string, meta: { ms: number; ip: string; ua: string; status: number; cached: boolean }) {
  try {
    let a: Record<string, unknown> = {};
    try {
      a = JSON.parse(bodyText);
    } catch {
      /* non-JSON body: keep the fields empty */
    }
    console.log(
      JSON.stringify({
        svc: 'proofset',
        event: 'answer',
        rid,
        case_id: a.case_id,
        decision: a.decision,
        evidence: a.evidence,
        ms: meta.ms,
        cached: meta.cached,
        status: meta.status,
        ipHash: ipHash(meta.ip),
        ua: meta.ua.slice(0, 80),
      }),
    );
  } catch {
    /* log-only */
  }
}
