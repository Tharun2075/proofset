import { z } from 'zod';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { getClient, MODELS, packetText, withTimeout } from './llm';
import type { Answer, CaseInput, EngineAnswer } from './types';

const AnswerSchema = z.object({
  reasoning: z.string().describe('at most 4 short sentences'),
  decision: z.enum(['eligible', 'ineligible', 'insufficient_info']),
  evidence: z.array(z.string()).describe('1 to 5 distinct document ids: the smallest set that proves the decision'),
});

const RULES = `Rules:
- A final policy replaces its draft. An official correction replaces the earlier record it corrects.
- Unofficial messages (chats, emails from friends, rumours) never prove anything.
- A proven disqualifier is enough to rule the student out: ineligible, evidence = governing policy + the record proving the failure (the correction, not the corrected record).
- eligible only when every criterion of the final policy is proven by official records: evidence = policy + one record per criterion (a record covering two criteria counts once).
- Otherwise (missing evidence, or conflicting records of equal authority) answer insufficient_info: evidence = policy + the conflicting or partial records.
- A missing or conflicting fact matters only if some possible value would change the answer. When every possible value gives the same result (the branch is unknown but the value clears every branch's bar; official records of equal authority give different values that all pass, or all fail, the bar), decide on it and cite the policy + one such record.
- An official list proves a student's absence from it only when it says it is complete (e.g. "all other students have zero backlogs"); otherwise a record that does not mention the student proves nothing.
- Choose the smallest set of records that proves your answer. Never cite drafts, superseded records or messages.`;

export async function crossCheck(input: CaseInput, ms: number): Promise<Answer & { reasoning: string }> {
  const res = await withTimeout(
    getClient().messages.parse({
      model: MODELS.cross,
      max_tokens: 1200,
      system: `You decide student eligibility from a packet of documents.\n${RULES}`,
      messages: [{ role: 'user', content: `Question: ${input.question || 'Is the student eligible?'}\n\n${packetText(input.docs)}` }],
      output_config: { format: zodOutputFormat(AnswerSchema) },
    }),
    ms,
    'crosscheck',
  );
  if (!res.parsed_output) throw new Error('crosscheck: no parsed output');
  return res.parsed_output;
}

const TieSchema = z.object({
  reasoning: z.string(),
  winner: z.enum(['A', 'B']),
});

/** Third call: sees both answers with their grounds and picks one. */
export async function tieBreak(
  input: CaseInput,
  engine: EngineAnswer,
  cross: Answer & { reasoning: string },
  ms: number,
): Promise<'A' | 'B'> {
  const quotes = engine.criteria
    .map((t) => `${t.key} [${t.state}]: ${t.quotes.map((q) => `${q.doc_id} "${q.quote}" (${q.status})`).join('; ') || 'no official record'}`)
    .join('\n');
  const ignored = engine.ignored.map((i) => `${i.id}: ${i.reason}`).join('\n');
  const body = `Question: ${input.question || 'Is the student eligible?'}

${packetText(input.docs)}

Answer A: ${engine.decision}, evidence ${engine.evidence.join(', ')}
Grounds A (per criterion):\n${quotes}\nIgnored by A:\n${ignored || 'none'}\nWhy A: ${engine.why}

Answer B: ${cross.decision}, evidence ${cross.evidence.join(', ')}
Why B: ${cross.reasoning}

Check the quotes against the documents. Which answer follows the rules?`;
  const res = await withTimeout(
    getClient().messages.parse({
      model: MODELS.tiebreak,
      max_tokens: 1000,
      system: `You referee two answers to a student eligibility question.\n${RULES}`,
      messages: [{ role: 'user', content: body }],
      output_config: { format: zodOutputFormat(TieSchema) },
    }),
    ms,
    'tiebreak',
  );
  if (!res.parsed_output) throw new Error('tiebreak: no parsed output');
  return res.parsed_output.winner;
}
