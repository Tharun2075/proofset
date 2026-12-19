import type { NextConfig } from 'next';
import { execSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';

/** Commit for /api/health: Vercel's git SHA, else a .commit-sha file written before an archive deploy, else local git. */
function buildCommit(): string {
  if (process.env.VERCEL_GIT_COMMIT_SHA) return process.env.VERCEL_GIT_COMMIT_SHA;
  if (existsSync('.commit-sha')) return readFileSync('.commit-sha', 'utf8').trim();
  try { return execSync('git rev-parse HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { return 'unknown'; }
}

// next/font self-hosts the fonts; Next's own bootstrap scripts and the page's style attributes are inline, so those two allow 'unsafe-inline'.
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === 'production' ? '' : " 'unsafe-eval'"}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [{
      source: '/:path*',
      headers: [
        { key: 'Content-Security-Policy', value: csp },
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      ],
    }];
  },
  env: { BUILD_COMMIT_SHA: buildCommit(), BUILD_AT: new Date().toISOString() },
};

export default nextConfig;
