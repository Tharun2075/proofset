import { NextRequest, NextResponse } from 'next/server';
import { runCase, type RunResult } from '@/lib/engine';
import { cacheGet, cacheSet, requestKey, takeToken } from '@/lib/guard';
import { InputError, normalizeInput } from '@/lib/normalize';
import { fallbackAnswer } from '@/lib/validate';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const MAX_BODY = 1_000_000;
const GLOBAL_BURST = Number(process.env.RATE_GLOBAL_BURST || 120);
const GLOBAL_PER_MIN = Number(process.env.RATE_GLOBAL_PER_MIN || 240);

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
  // global bucket caps model spend even if per-IP keys are spoofed (Vercel overwrites x-real-ip, so spoofing needs a proxy chain)
  if (!takeToken(`ip:${ip}`) || !takeToken('global', Date.now(), GLOBAL_BURST, GLOBAL_PER_MIN)) return json({ error: 'rate limited, retry in a few seconds' }, 429);

  let body: unknown;
  try {
    if (Number(req.headers.get('content-length') || 0) > MAX_BODY) return json({ error: `body over ${MAX_BODY} bytes` }, 413);
    const raw = await req.text(); // Vercel also caps function bodies at 4.5 MB before we get here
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
  const noCache = process.env.PROOFSET_NO_CACHE === '1';
  const hit = noCache ? undefined : cacheGet<RunResult>(key);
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
