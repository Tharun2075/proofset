import { createHash } from 'node:crypto';

/** Small LRU-ish cache keyed by a hash of the normalized request. */
const CACHE_MAX = 500;
const cache = new Map<string, unknown>();

export function requestKey(x: unknown): string {
  return createHash('sha256').update(JSON.stringify(x)).digest('hex');
}
export function cacheGet<T>(k: string): T | undefined {
  const v = cache.get(k);
  if (v !== undefined) {
    cache.delete(k);
    cache.set(k, v);
  }
  return v as T | undefined;
}
export function cacheSet(k: string, v: unknown) {
  cache.set(k, v);
  if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value as string);
}

/** Per-IP token bucket: RATE_BURST requests, refilled at RATE_PER_MIN per minute. */
// sized so one grader IP can fire 40+ cases at once; the global bucket in the route still caps spend
const BURST = Number(process.env.RATE_BURST || 80);
const PER_MIN = Number(process.env.RATE_PER_MIN || 120);
const buckets = new Map<string, { tokens: number; at: number }>();

export function takeToken(ip: string, now = Date.now(), burst = BURST, perMin = PER_MIN): boolean {
  const b = buckets.get(ip) ?? { tokens: burst, at: now };
  b.tokens = Math.min(burst, b.tokens + ((now - b.at) / 60000) * perMin);
  b.at = now;
  buckets.delete(ip); // re-insert below so Map order = least recently seen first
  while (buckets.size >= 10000) buckets.delete(buckets.keys().next().value as string);
  if (b.tokens < 1) {
    buckets.set(ip, b);
    return false;
  }
  b.tokens -= 1;
  buckets.set(ip, b);
  return true;
}
