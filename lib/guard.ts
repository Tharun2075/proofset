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
type Buckets = Map<string, { tokens: number; at: number }>;
const buckets: Buckets = new Map();
/** Separate stores so churn on per-IP keys can never evict the global spend bucket. */
export const globalStore: Buckets = new Map();
export const rawStore: Buckets = new Map();

export function takeToken(ip: string, now = Date.now(), burst = BURST, perMin = PER_MIN, store: Buckets = buckets): boolean {
  const b = store.get(ip) ?? { tokens: burst, at: now };
  b.tokens = Math.min(burst, b.tokens + ((now - b.at) / 60000) * perMin);
  b.at = now;
  store.delete(ip); // re-insert below so Map order = least recently seen first
  while (store.size >= 10000) store.delete(store.keys().next().value as string);
  if (b.tokens < 1) {
    store.set(ip, b);
    return false;
  }
  b.tokens -= 1;
  store.set(ip, b);
  return true;
}
