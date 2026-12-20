import { describe, expect, it } from 'vitest';
import { withModelFallback } from '../lib/fallback';

const fake = (fail: Record<string, number>) => {
  const seen: string[] = [];
  const client = {
    messages: {
      async parse(p: { model: string }) {
        seen.push(p.model);
        if (fail[p.model]) throw Object.assign(new Error('api'), { status: fail[p.model] });
        return { model: p.model };
      },
    },
  };
  return { client: withModelFallback(client), seen };
};

describe('R2-6 model fallback chain', () => {
  it('a 429 on Sonnet retries on Haiku', async () => {
    const { client, seen } = fake({ 'claude-sonnet-5-5': 429 });
    await expect(client.messages.parse({ model: 'claude-sonnet-5-5' })).resolves.toEqual({ model: 'claude-haiku-5-5' });
    expect(seen).toEqual(['claude-sonnet-5-5', 'claude-haiku-5-5']);
  });
  it('a 529 overload on Sonnet also retries on Haiku', async () => {
    const { client } = fake({ 'claude-sonnet-5-5': 529 });
    await expect(client.messages.parse({ model: 'claude-sonnet-5-5' })).resolves.toEqual({ model: 'claude-haiku-5-5' });
  });
  it('a 400 is not retried, and Haiku failing too goes to the existing fallback (throws)', async () => {
    const a = fake({ 'claude-sonnet-5-5': 400 });
    await expect(a.client.messages.parse({ model: 'claude-sonnet-5-5' })).rejects.toMatchObject({ status: 400 });
    expect(a.seen).toEqual(['claude-sonnet-5-5']);
    const b = fake({ 'claude-sonnet-5-5': 503, 'claude-haiku-5-5': 503 });
    await expect(b.client.messages.parse({ model: 'claude-sonnet-5-5' })).rejects.toMatchObject({ status: 503 });
    expect(b.seen).toEqual(['claude-sonnet-5-5', 'claude-haiku-5-5']);
  });
});
