import type { NextConfig } from 'next';
import { execSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';

/** Commit for /api/health: Vercel's git SHA, else a .commit-sha file written before an archive deploy, else local git. */
function buildCommit(): string {
  if (process.env.VERCEL_GIT_COMMIT_SHA) return process.env.VERCEL_GIT_COMMIT_SHA;
  if (existsSync('.commit-sha')) return readFileSync('.commit-sha', 'utf8').trim();
  try { return execSync('git rev-parse HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { return 'unknown'; }
}

const nextConfig: NextConfig = {
  poweredByHeader: false,
  env: { BUILD_COMMIT_SHA: buildCommit(), BUILD_AT: new Date().toISOString() },
};

export default nextConfig;
