import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'API docs: ProofSet',
  description: 'The ProofSet request and response contract, the decision rules in plain words, and the limits.',
};

const REQUEST = `{
  "case_id": "DEMO-1",
  "question": "Is Asha eligible for the Nexa drive?",
  "documents": [
    {"id": "D1", "text": "Nexa final policy: CGPA at least 7.0 and zero active backlogs."},
    {"id": "D2", "text": "DRAFT Nexa policy: CGPA at least 7.5."},
    {"id": "D3", "text": "Registrar transcript: Asha CGPA 7.2."},
    {"id": "D4", "text": "Chat: someone said Asha has a backlog."},
    {"id": "D5", "text": "Exam cell: Asha has no active backlogs."}
  ]
}`;
const RESPONSE = `{"case_id": "DEMO-1", "decision": "eligible", "evidence": ["D1", "D3", "D5"]}`;
const CURL = `curl -s https://proofset-green.vercel.app/api/context-war \\
  -H 'content-type: application/json' -d @request.json`;

export default function Docs() {
  return (
    <main className="docs">
      <p><a href="/">&larr; Back to the demo</a></p>
      <h1>Proof<span className="mark">Set</span> API</h1>
      <p className="lede">One endpoint. Send a question and a packet of records; get a decision and the fewest records that prove it.</p>

      <section className="card" aria-labelledby="d-contract">
        <h2 id="d-contract" className="sub">Contract</h2>
        <p><code>POST /api/context-war</code>, <code>Content-Type: application/json</code>. CORS is open. <code>GET</code> on the same path returns a one-line usage note.</p>
        <div className="table-wrap" role="region" aria-label="Request and response fields, scrollable table" tabIndex={0}>
        <table className="results">
          <caption className="sr-only">Request and response fields</caption>
          <thead><tr><th scope="col">Field</th><th scope="col">Where</th><th scope="col">Meaning</th></tr></thead>
          <tbody>
            <tr><th scope="row"><code>case_id</code></th><td>request, response</td><td>Any string. Sent back unchanged.</td></tr>
            <tr><th scope="row"><code>question</code></th><td>request</td><td>The eligibility question, in plain words.</td></tr>
            <tr><th scope="row"><code>documents</code></th><td>request</td><td>List of <code>{'{id, text}'}</code>. Ids must be distinct.</td></tr>
            <tr><th scope="row"><code>decision</code></th><td>response</td><td><code>eligible</code>, <code>ineligible</code> or <code>insufficient_info</code>.</td></tr>
            <tr><th scope="row"><code>evidence</code></th><td>response</td><td>1 to 5 document ids from your input: the smallest set that proves the decision.</td></tr>
          </tbody>
        </table>
        </div>
        <p className="reason">Add <code>?trace=1</code> to also get the reasoning trace: each rule, the record that decided it and the quoted line. The default response is unchanged without it. Other common key names (<code>caseId</code>, <code>docs</code>, <code>records</code>) are accepted too.</p>
      </section>

      <section className="card" aria-labelledby="d-example">
        <h2 id="d-example" className="sub">Example</h2>
        <span className="label">Request</span>
        <pre className="codeblock" tabIndex={0}><code>{REQUEST}</code></pre>
        <span className="label">Call</span>
        <pre className="codeblock" tabIndex={0}><code>{CURL}</code></pre>
        <span className="label">Response</span>
        <pre className="codeblock" tabIndex={0}><code>{RESPONSE}</code></pre>
        <p className="reason">D2 is a draft and D4 is a chat message, so neither counts. D1 gives the rule, D3 the CGPA and D5 the backlog record.</p>
      </section>

      <section className="card" aria-labelledby="d-rules">
        <h2 id="d-rules" className="sub">How it decides, in plain words</h2>
        <ul className="rules">
          <li>A <strong>final policy</strong> sets the rules. A draft or &ldquo;not approved&rdquo; policy is ignored.</li>
          <li>An <strong>official correction</strong> replaces the value in the record it corrects. The original no longer counts.</li>
          <li>A <strong>message</strong> (chat, email from the student, hearsay) never proves anything.</li>
          <li>One proven failure of any rule means <code>ineligible</code>. Every rule proven met means <code>eligible</code>.</li>
          <li>A rule with no record, or two equally official records that disagree, means <code>insufficient_info</code>.</li>
          <li>Evidence is the fewest records that cover every rule used, at most 5, never a record you did not send.</li>
          <li>A model reads the records and quotes facts; the rules above run in code. A second, independent model checks the result, and a third call settles any disagreement.</li>
        </ul>
      </section>

      <section className="card" aria-labelledby="d-limits">
        <h2 id="d-limits" className="sub">Limits</h2>
        <ul className="rules">
          <li>Body up to 1 MB. Unreadable input gets HTTP 400 with a plain message, never a 500.</li>
          <li>A typical answer takes about 10 s. The route always answers within 25 s: if the models are slow, it returns a best guess from rules alone, in the same shape.</li>
          <li>Many calls at once are fine. Past the rate limit the answer is still HTTP 200 in shape, from the same rules-only path, with the header <code>x-proofset-limited: 1</code>.</li>
          <li>Identical requests are answered from a cache.</li>
          <li>All sample data is fictional. Scores are on AI-written cases, not on hidden ones: see the <a href="https://github.com/Tharun2075/proofset#results-on-held-out-cases">results table</a>.</li>
        </ul>
      </section>
    </main>
  );
}
