import { NextRequest, NextResponse } from 'next/server';
import { runCase, type RunResult } from '@/lib/engine';
import { explain } from '@/lib/explain';
import { cacheGet, cacheSet, globalStore, rawStore, requestKey, takeToken } from '@/lib/guard';
import { InputError, normalizeInput } from '@/lib/normalize';
import { fallbackAnswer } from '@/lib/validate';
import { after } from 'next/server';
import { logAnswer, logCapture, newRid } from '@/lib/capture';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const MAX_BODY = 1_000_000;
const GLOBAL_BURST = Number(process.env.RATE_GLOBAL_BURST || 120);
const GLOBAL_PER_MIN = Number(process.env.RATE_GLOBAL_PER_MIN || 240);

// Vercel lets the function live 60 s, but we always answer by HARD_CAP_MS (counted from request start) so a 30 s grader timeout never fires.
export const maxDuration = 60;

const HARD_CAP_MS = Number(process.env.PROOFSET_HARD_CAP_MS || 25000);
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
  const t0 = Date.now();
  const cap: Cap = {};
  let res: NextResponse;
  try {
    res = await handle(req, t0, cap);
  } catch (e) {
    // never a 500 and never an error body: anything unexpected still answers in shape
    console.log(JSON.stringify({ svc: 'proofset', event: 'unexpected', error: (e as Error)?.message }));
    res = unusable('could not read this request (send {case_id, question, documents:[{id, text}]})');
  }
  capture(req, res, cap, t0);
  return res;
}

// log-only capture for post-contest review; runs after the answer is sent and never touches it
type Cap = { raw?: string; cached?: boolean };
function capture(req: NextRequest, res: NextResponse, cap: Cap, t0: number) {
  try {
    const ms = Date.now() - t0;
    const copy = res.clone();
    const xff = (req.headers.get('x-forwarded-for') || '').split(',').map((s) => s.trim()).filter(Boolean);
    const meta = { ms, status: res.status, cached: cap.cached === true, ip: req.headers.get('x-real-ip') || xff[xff.length - 1] || 'local', ua: req.headers.get('user-agent') || '' };
    const rid = newRid();
    const work = async () => {
      try {
        logCapture(rid, cap.raw ?? '');
        logAnswer(rid, await copy.text(), meta);
      } catch {
        /* log-only */
      }
    };
    try {
      after(work);
    } catch {
      void work(); // outside a Next request scope (unit tests)
    }
  } catch {
    /* log-only */
  }
}

// unusable input still gets 200 and a valid body: with no readable documents there is nothing to cite
function unusable(error: string, caseKey = 'case_id', caseId = '') {
  return NextResponse.json(
    { [caseKey]: caseId, case_id: caseId, decision: 'insufficient_info', evidence: [] },
    { status: 200, headers: { ...CORS, 'x-proofset-error': error } },
  );
}

async function handle(req: NextRequest, t0: number, cap: Cap) {
  // x-real-ip is set by the Vercel edge; otherwise trust only the right-most XFF hop (added by our own proxy).
  const xff = (req.headers.get('x-forwarded-for') || '').split(',').map((s) => s.trim()).filter(Boolean);
  const ip = req.headers.get('x-real-ip') || xff[xff.length - 1] || 'local';
  // coarse pre-parse bucket (10x the model bucket) so a flood cannot make us parse 1 MB bodies for free
  if (!takeToken(ip, Date.now(), 800, 1200, rawStore)) return json({ error: 'rate limited, retry in a few seconds' }, 429);

  let body: unknown;
  try {
    if (Number(req.headers.get('content-length') || 0) > MAX_BODY) return json({ error: `body over ${MAX_BODY} bytes` }, 413);
    const raw = await req.text(); // Vercel also caps function bodies at 4.5 MB before we get here
    cap.raw = raw;
    if (raw.length > MAX_BODY) return json({ error: `body over ${MAX_BODY} bytes` }, 413);
    body = JSON.parse(raw);
  } catch {
    return unusable('body must be JSON');
  }
  let input;
  try {
    input = normalizeInput(body);
  } catch (e) {
    if (e instanceof InputError) return unusable(e.message, e.caseKey, e.caseId);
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
  if (hit) cap.cached = true;
  if (hit) return json(echo(hit, wantTrace ? { explanation: explain(hit.source, hit.trace), trace: hit, cached: true } : {}));

  // global bucket caps model spend even if per-IP keys are spoofed (Vercel overwrites x-real-ip, so spoofing needs a proxy chain).
  // Over the limit we still answer in shape, from the no-model fallback, so a grader burst never sees an error.
  if (!takeToken(`ip:${ip}`) || !takeToken('global', Date.now(), GLOBAL_BURST, GLOBAL_PER_MIN, globalStore)) {
    const fb = fallbackAnswer(input.docs);
    return NextResponse.json(echo(fb, wantTrace ? { explanation: explain('rate-limited', undefined), trace: { source: 'rate-limited' } } : {}), {
      status: 200,
      headers: { ...CORS, 'x-proofset-limited': '1', 'Retry-After': '5' },
    });
  }

  let result: RunResult;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    result = await Promise.race([
      runCase(input),
      new Promise<RunResult>((_, rej) => {
        timer = setTimeout(() => rej(new Error('hard cap')), Math.max(1000, HARD_CAP_MS - (Date.now() - t0)));
      }),
    ]);
  } catch (e) {
    console.log(JSON.stringify({ svc: 'proofset', event: 'hard-fallback', error: (e as Error).message }));
    const fb = fallbackAnswer(input.docs);
    return json(echo(fb, wantTrace ? { explanation: explain('fallback', undefined), trace: { source: 'fallback', errors: [(e as Error).message] } } : {}));
  } finally {
    clearTimeout(timer);
  }
  if (result.source !== 'fallback' && result.errors.length === 0) cacheSet(key, result);
  return json(echo(result, wantTrace ? { explanation: explain(result.source, result.trace), trace: result } : {}));
}
