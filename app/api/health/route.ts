import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

/** GET /api/health: which commit is live. No model call, no secrets. */
export function GET() {
  return NextResponse.json(
    {
      ok: true,
      commit: process.env.BUILD_COMMIT_SHA || 'unknown',
      deployment: process.env.VERCEL_URL ?? null,
      deployment_id: process.env.VERCEL_DEPLOYMENT_ID ?? null,
      env: process.env.VERCEL_ENV ?? 'local',
      built_at: process.env.BUILD_AT ?? null,
    },
    { headers: { 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' } },
  );
}
