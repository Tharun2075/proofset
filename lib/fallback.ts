/** Model fallback chain: on a 429 / 5xx from the API, retry the same call on the next model (Sonnet -> Haiku); past the end, the error goes to the existing fallback. */
export const NEXT_MODEL: Record<string, string> = { 'claude-sonnet-5-5': 'claude-haiku-5-5' };

export function retryable(e: unknown): boolean {
  const s = (e as { status?: unknown } | null)?.status;
  return typeof s === 'number' && (s === 429 || s >= 500);
}

type Call = (params: { model: string } & Record<string, unknown>, opts?: unknown) => PromiseLike<unknown>;

export function chain<F extends Call>(call: F): F {
  return (async (params: Parameters<F>[0], opts?: unknown) => {
    let p = params;
    for (;;) {
      try {
        return await call(p, opts);
      } catch (e) {
        const next = NEXT_MODEL[p.model];
        if (!next || !retryable(e)) throw e;
        p = { ...p, model: next };
      }
    }
  }) as unknown as F;
}

/** Wrap a client's messages.parse / messages.create in the chain (in place). */
export function withModelFallback<T extends { messages: object }>(client: T): T {
  const m = client.messages as unknown as Record<'parse' | 'create', Call | undefined>;
  for (const k of ['parse', 'create'] as const) {
    const f = m[k];
    if (typeof f === 'function') m[k] = chain(f.bind(client.messages));
  }
  return client;
}
