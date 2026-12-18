import { NextRequest, NextResponse } from 'next/server';
import { runCase, type RunResult } from '@/lib/engine';
import { cacheGet, cacheSet, requestKey, takeToken } from '@/lib/guard';
import { InputError, normalizeInput } from '@/lib/normalize';
import { fallbackAnswer } from '@/lib/validate';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const MAX_BODY = 1_000_000;

export const maxDuration = 30;

const HARD_CAP_MS = 25000;
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Access-Control-Max-Age': '86400',
};

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: CORS });
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS });
}

export async function GET() {
  return json({
    usage:
      'POST JSON {case_id, question, documents:[{id, text}]} -> {case_id, decision: eligible|ineligible|insufficient_info, evidence: [1-5 document ids]}. Add ?trace=1 for the reasoning trace.',
  });
}

export async function POST(req: NextRequest) {
  // x-real-ip is set by the Vercel edge; otherwise trust only the right-most XFF hop (added by our own proxy).
  const xff = (req.headers.get('x-forwarded-for') || '').split(',').map((s) => s.trim()).filter(Boolean);
  const ip = req.headers.get('x-real-ip') || xff[xff.length - 1] || 'local';
  if (!takeToken(ip)) return json({ error: 'rate limited, retry in a few seconds' }, 429);

  let body: unknown;
  try {
    const raw = await req.text();
    if (raw.length > MAX_BODY) return json({ error: `body over ${MAX_BODY} bytes` }, 413);
    body = JSON.parse(raw);
  } catch {
    return json({ error: 'body must be JSON' }, 400);
  }
  let input;
  try {
    input = normalizeInput(body);
  } catch (e) {
    if (e instanceof InputError) return json({ error: e.message }, 400);
    throw e;
  }
  const wantTrace = req.nextUrl.searchParams.get('trace') === '1';
  const echo = (r: Pick<RunResult, 'decision' | 'evidence'>, extra: Record<string, unknown> = {}) => ({
    [input.caseKey]: input.caseId,
    case_id: input.caseId,
    decision: r.decision,
    evidence: r.evidence,
    ...extra,
  });

  const key = requestKey({ q: input.question, d: input.docs, k: process.env.KILL || '' });
  const hit = cacheGet<RunResult>(key);
  if (hit) return json(echo(hit, wantTrace ? { trace: hit, cached: true } : {}));

  let result: RunResult;
  try {
    result = await Promise.race([
      runCase(input),
      new Promise<RunResult>((_, rej) => setTimeout(() => rej(new Error('hard cap')), HARD_CAP_MS)),
    ]);
  } catch (e) {
    console.log(JSON.stringify({ svc: 'proofset', event: 'hard-fallback', error: (e as Error).message }));
    const fb = fallbackAnswer(input.docs);
    return json(echo(fb, wantTrace ? { trace: { source: 'fallback', errors: [(e as Error).message] } } : {}));
  }
  if (result.source !== 'fallback' && result.errors.length === 0) cacheSet(key, result);
  return json(echo(result, wantTrace ? { trace: result } : {}));
}
