export interface GrantRecord {
  grant_id: string;
  title: string;
  repo_slug: string;
  sponsor: string;
  grantee: string;
  required_license: string;
  min_release_tag: string;
  tranche_amount_usd: number;
  acceptance_criteria: string;
  status: string;
  released_submission_id: string;
  rubric_digest: string;
}

export interface SubmissionRecord {
  submission_id: string;
  grant_id: string;
  repo_slug: string;
  submitted_by: string;
  release_tag: string;
  deliverable_summary: string;
  proof_url: string;
  status: string;
  verdict: string;
  score: number;
  failed_gates: string[];
  met_criteria: string[];
  missing_criteria: string[];
  rationale: string;
  provenance_digest: string;
}

export interface VerificationReceipt {
  receipt_id: string;
  submission_id: string;
  grant_id: string;
  repo_slug: string;
  verified_by: string;
  verdict: string;
  score: number;
  hard_gates_passed: boolean;
  failed_gates: string[];
  observed_license: string;
  observed_release_tag: string;
  observed_pushed_at: string;
  met_criteria: string[];
  missing_criteria: string[];
  rationale: string;
  provenance_digest: string;
  rubric_digest: string;
  tranche_amount_usd: number;
  released: boolean;
  receipt_digest: string;
}

export const REPO_PRESETS = [
  {
    label: "genlayer-js",
    repoSlug: "genlayerlabs/genlayer-js",
    title: "GenLayer TypeScript SDK Milestone",
    license: "MIT",
    criteria:
      "Active non-archived repository under MIT license with published non-draft release documenting TypeScript client methods, transaction lifecycle helpers, and developer usage.",
  },
  {
    label: "genlayer-boilerplate",
    repoSlug: "genlayerlabs/genlayer-project-boilerplate",
    title: "GenLayer Developer Boilerplate",
    license: "MIT",
    criteria:
      "Public MIT-licensed repository containing Intelligent Contract examples, frontend integration scaffolding, and clear deployment instructions.",
  },
  {
    label: "Next.js",
    repoSlug: "vercel/next.js",
    title: "Open-Source Web Framework Release Audit",
    license: "MIT",
    criteria:
      "Active MIT-licensed repository with a public non-draft release including detailed release notes and changelog highlights.",
  },
];

export const SAMPLE_VERIFIED_RECEIPTS: VerificationReceipt[] = [
  {
    receipt_id: "GGR-SUB-0001",
    submission_id: "SUB-0001",
    grant_id: "GRT-0001",
    repo_slug: "genlayerlabs/genlayer-js (Simulation Reference)",
    verified_by: "0x70997970C51812dc3A010C7d01b50e0d17dc79C8",
    verdict: "APPROVED",
    score: 92,
    hard_gates_passed: true,
    failed_gates: [],
    observed_license: "MIT",
    observed_release_tag: "v0.18.0",
    observed_pushed_at: "2026-11-20T12:00:00Z",
    met_criteria: [
      "MIT OSI license verified on live GitHub API",
      "Non-draft public release verified with changelog notes",
      "Active non-archived repository",
    ],
    missing_criteria: [],
    rationale:
      "All deterministic hard gates passed and release notes confirm TypeScript client & receipt lifecycle deliverables (score 92/100 >= 70 threshold).",
    provenance_digest:
      "2c8a4b6d8e0f1a2b3c4d5e6f708192a3b4c5d6e7f8091a2b3c4d5e6f708192a3",
    rubric_digest:
      "9f8e7d6c5b4a392817263544536271809f8e7d6c5b4a39281726354453627180",
    tranche_amount_usd: 15000,
    released: true,
    receipt_digest:
      "7a6b5c4d3e2f1098a7b6c5d4e3f201928374655647382910a1b2c3d4e5f60718",
  },
  {
    receipt_id: "GGR-SUB-0002",
    submission_id: "SUB-0002",
    grant_id: "GRT-0002",
    repo_slug: "example-org/partial-sdk (Simulation Reference)",
    verified_by: "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC",
    verdict: "NEEDS_REVISION",
    score: 55,
    hard_gates_passed: true,
    failed_gates: [],
    observed_license: "MIT",
    observed_release_tag: "v0.9.0",
    observed_pushed_at: "2026-11-18T08:40:00Z",
    met_criteria: ["MIT license confirmed", "Public tag v0.9.0 published"],
    missing_criteria: ["Missing integration test documentation in release notes"],
    rationale:
      "Fail-closed threshold enforced: rubric score 55/100 is below the 70-point approval gate. Tranche release remains locked until revision.",
    provenance_digest:
      "4d5e6f708192a3b4c5d6e7f8091a2b3c4d5e6f708192a3b4c5d6e7f8091a2b3c",
    rubric_digest:
      "11223344556677889900aabbccddeeff11223344556677889900aabbccddeeff",
    tranche_amount_usd: 8000,
    released: false,
    receipt_digest:
      "5f4e3d2c1b0a9f8e7d6c5b4a3928172635445362718091a2b3c4d5e6f708192a",
  },
  {
    receipt_id: "GGR-SUB-0003",
    submission_id: "SUB-0003",
    grant_id: "GRT-0003",
    repo_slug: "example-org/wrong-license-repo (Simulation Reference — Hard Gate)",
    verified_by: "0x90F79bf6EB2c4f870365E785982E1f101E93b906",
    verdict: "REJECTED",
    score: 0,
    hard_gates_passed: false,
    failed_gates: ["license_mismatch:expected_APACHE-2.0_got_MIT"],
    observed_license: "MIT",
    observed_release_tag: "v1.0.0",
    observed_pushed_at: "2026-11-12T15:00:00Z",
    met_criteria: [],
    missing_criteria: ["license_mismatch:expected_APACHE-2.0_got_MIT"],
    rationale:
      "Fail-closed deterministic gate failure: license_mismatch:expected_APACHE-2.0_got_MIT. LLM evaluation bypassed and tranche blocked.",
    provenance_digest:
      "8899aabbccddeeff00112233445566778899aabbccddeeff0011223344556677",
    rubric_digest:
      "fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210",
    tranche_amount_usd: 5000,
    released: false,
    receipt_digest:
      "0a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f9",
  },
];
