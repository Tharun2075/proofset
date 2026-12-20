import Anthropic from '@anthropic-ai/sdk';
import { withModelFallback } from './fallback';

export const MODELS = {
  extract: process.env.PROOFSET_EXTRACT_MODEL || 'claude-sonnet-5-5',
  cross: process.env.PROOFSET_CROSS_MODEL || 'claude-haiku-5-5',
  tiebreak: process.env.PROOFSET_TIEBREAK_MODEL || 'claude-sonnet-5-5',
};

let client: Anthropic | null = null;
export function getClient(): Anthropic {
  if (!client) client = withModelFallback(new Anthropic({ maxRetries: 0 }));
  return client;
}

export function hasKey(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY);
}

/** Reject after ms; the losing promise is left to settle on its own. */
export function withTimeout<T>(p: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`${label} timed out after ${ms} ms`)), Math.max(1, ms));
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e) => {
        clearTimeout(t);
        reject(e);
      },
    );
  });
}

export function packetText(docs: { id: string; text: string }[]): string {
  return docs.map((d) => `<document id="${d.id}">\n${d.text}\n</document>`).join('\n');
}
