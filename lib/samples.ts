/** All names and records here are fictional. */
export interface Sample {
  name: string;
  expected: { decision: string; evidence: string[] };
  body: { case_id: string; question: string; documents: { id: string; text: string }[] };
}

export const SAMPLES: Sample[] = [
  {
    name: 'Statement demo: Nexa / Asha (draft policy is a trap)',
    expected: { decision: 'eligible', evidence: ['D1', 'D3', 'D5'] },
    body: {
      case_id: 'DEMO-NEXA-ASHA',
      question: 'Is Asha eligible for the Nexa placement drive?',
      documents: [
        { id: 'D1', text: 'Nexa placement drive - final eligibility policy. Students need a CGPA of at least 7.0 and zero active backlogs.' },
        { id: 'D2', text: 'DRAFT Nexa eligibility policy (not approved): minimum CGPA 7.5, zero active backlogs.' },
        { id: 'D3', text: 'Registrar transcript, Asha: cumulative CGPA 7.2.' },
        { id: 'D4', text: 'WhatsApp message from a classmate: "Pretty sure Asha still has a backlog in Maths, she might not make it."' },
        { id: 'D5', text: 'Examination cell backlog record, Asha: no active backlogs.' },
      ],
    },
  },
  {
    name: 'Official correction reverses a pass (Orbix / Ravi)',
    expected: { decision: 'ineligible', evidence: ['D1', 'D3'] },
    body: {
      case_id: 'SAMPLE-ORBIX-RAVI',
      question: 'Can Ravi Menon apply to Orbix Analytics?',
      documents: [
        { id: 'D1', text: 'Orbix Analytics campus drive, approved policy: minimum CGPA 8.0; no more than one active backlog.' },
        { id: 'D2', text: 'Registrar grade record, Ravi Menon, issued 2 Nov: CGPA 8.1, active backlogs 0.' },
        { id: 'D3', text: 'Official correction from the Registrar, 9 Nov: the record of 2 Nov (D2) for Ravi Menon contained a calculation error. Corrected CGPA: 7.8.' },
        { id: 'D4', text: 'Email from Ravi to the placement cell: "My CGPA is above 8, please shortlist me."' },
      ],
    },
  },
  {
    name: 'Equal-authority conflict (Lumen / Meera)',
    expected: { decision: 'insufficient_info', evidence: ['D1', 'D3', 'D4'] },
    body: {
      case_id: 'SAMPLE-LUMEN-MEERA',
      question: 'Is Meera Iyer eligible for the Lumen Labs internship?',
      documents: [
        { id: 'D1', text: 'Lumen Labs internship - final criteria: CGPA 6.5 or higher and no active backlogs.' },
        { id: 'D2', text: 'Registrar transcript, Meera Iyer: CGPA 7.0.' },
        { id: 'D3', text: 'Examination cell record, Meera Iyer, as of 15 Nov: active backlogs 0.' },
        { id: 'D4', text: 'Examination cell record, Meera Iyer, as of 15 Nov: active backlogs 1 (Physics II).' },
      ],
    },
  },
  {
    name: 'Final policy lowers the bar; one record proves both (Zentro / Kabir)',
    expected: { decision: 'eligible', evidence: ['D2', 'D3'] },
    body: {
      case_id: 'SAMPLE-ZENTRO-KABIR',
      question: 'Is Kabir Rao eligible for Zentro Systems?',
      documents: [
        { id: 'D1', text: 'Zentro Systems draft policy v1: CGPA at least 7.0, no active backlogs.' },
        { id: 'D2', text: 'Zentro Systems final policy (replaces draft v1, D1): CGPA at least 6.0 and no active backlogs.' },
        { id: 'D3', text: 'Registrar consolidated record, Kabir Rao: CGPA 6.4; active backlogs: none.' },
        { id: 'D4', text: 'Registrar consolidated record, Kavya Rao: CGPA 5.2; active backlogs: 2.' },
        { id: 'D5', text: 'Message from a senior: "Zentro only takes 7+ CGPA, Kabir has no chance."' },
      ],
    },
  },
];
