import { z } from 'zod';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { getClient, MODELS, packetText, withTimeout } from './llm';
import type { CaseInput, Extraction } from './types';

export const ExtractionSchema = z.object({
  target_student: z.string().describe('The student the question asks about'),
  target_drive: z.string().describe('The company / drive / programme the question asks about'),
  documents: z.array(
    z.object({
      id: z.string(),
      kind: z.enum(['final_policy', 'draft_policy', 'official_record', 'official_correction', 'unofficial_message', 'other']),
      about_target_student: z.boolean().describe('true if the record is about the target student (policies: true)'),
      about_target_drive: z.boolean().describe('true if a policy is for the target drive; records: true'),
      supersedes: z.array(z.string()).describe('ids of documents this one explicitly replaces or corrects'),
      supersede_scope: z.enum(['full', 'partial']).describe('full = replaces the whole earlier document; partial = corrects only some facts'),
    }),
  ),
  criteria: z.array(
    z.object({
      key: z.string().describe('short snake_case name, e.g. cgpa, active_backlogs'),
      policy_doc: z.string().describe('id of the policy document that states this criterion'),
      description: z.string().describe('at most 8 words'),
      op: z.enum(['gte', 'lte', 'gt', 'lt', 'eq', 'true', 'false', 'other']),
      threshold: z.number().nullable(),
    }),
  ),
  facts: z.array(
    z.object({
      doc_id: z.string(),
      criterion_key: z.string().describe('must match a criteria key'),
      value_text: z.string().describe('the value as written, at most 6 words'),
      value_number: z.number().nullable(),
      value_bool: z.boolean().nullable(),
      status: z.enum(['meets', 'fails', 'unknown']).describe('does this value meet that criterion of the policy it belongs to'),
      quote: z.string().describe('exact words from the document, at most 12 words'),
    }),
  ),
});

export const EXTRACT_PROMPT = `You read a packet of records for a student eligibility question. Do NOT decide eligibility. Only describe each document and pull out facts, faithfully.

Rules for classifying documents:
- final_policy: an approved / final / official eligibility policy or rule set. draft_policy: a draft, proposal, outdated or superseded policy version.
- official_record: an official record about a student (transcript, registrar, exam cell, placement office record).
- official_correction: an official record that corrects or amends an earlier record. Put the corrected document id(s) in supersedes.
- unofficial_message: chats, emails, rumours, messages from students/friends/recruiters that are not official records, claims "I heard...", forwarded messages.
- other: anything else (notices, unrelated students, other drives).
- An official waiver / exemption / relaxation granted to the target student for one requirement is official_correction with supersede_scope partial; put the record(s) whose value it overrides in supersedes. A waiver that is only requested, pending or not yet approved is NOT a correction.
- supersedes: only ids that this document itself says it replaces / corrects / updates (or a final policy that clearly is the final version of a draft). Use [] otherwise.

Criteria: list every requirement in every policy document (final AND draft), one entry per requirement per policy, with the numeric threshold where one exists. Example: "CGPA of at least 7.0" -> key cgpa, op gte, threshold 7. "zero active backlogs" -> key active_backlogs, op lte, threshold 0. Use the same key for the same requirement across policies.

Facts: ONLY for official_record and official_correction documents about the target student (skip policies, messages, notices and other students' records: they are never used), list each value it states for any criterion, with criterion_key, the value (value_number for numbers; backlog count "no active backlogs" -> 0), status against the requirement in the FINAL policy (or the only policy) and the exact quote. A document may give several facts. Do not invent facts that are not written. When an official record or office notice says a final-policy value for the target student (or the final threshold itself, e.g. a pending annexure) is pending, withheld, not issued or not on file, add one fact from that document with status unknown, value_number and value_bool null, value_text "pending". For a GRANTED waiver of a requirement, add one fact from the waiver document for that criterion with status meets and value_text "waived" (or the relaxed value against the relaxed limit). For a waiver that is requested or pending, add one fact from that document with status unknown and value_text "pending".`;

export async function extract(input: CaseInput, ms: number): Promise<Extraction> {
  const client = getClient();
  const user = `Question: ${input.question || '(none given: is the student eligible?)'}\nCase: ${input.caseId}\n\n${packetText(input.docs)}`;
  const res = await withTimeout(
    client.messages.parse({
      model: MODELS.extract,
      max_tokens: 8000,
      system: EXTRACT_PROMPT,
      messages: [{ role: 'user', content: user }],
      output_config: { format: zodOutputFormat(ExtractionSchema) },
    }),
    ms,
    'extract',
  );
  const out = res.parsed_output;
  if (!out) throw new Error('extract: no parsed output');
  return out as Extraction;
}
