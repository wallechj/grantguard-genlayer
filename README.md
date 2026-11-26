# GrantGuard — Verifiable Open-Source Release & Milestone Gatekeeper on GenLayer

**GrantGuard** is a GenLayer Intelligent Contract and full-stack Next.js dApp that brings transparent, fail-closed milestone verification to DAO grants, ecosystem funds, and open-source bounties.

## Why GenLayer? (The Trust Problem)

DAO treasuries and grant programs distribute millions in milestone tranches, yet milestone review remains slow, opaque, and subjective—while standard smart contracts cannot inspect real GitHub repositories, open-source licenses, or release notes.

GrantGuard solves this with a two-stage GenLayer consensus pipeline:
1. **Stage 1 — Live GitHub Provenance Consensus (`gl.eq_principle.strict_eq` + `gl.nondet.web.get`)**: Independent validators fetch public GitHub REST API metadata (`/repos/{owner}/{repo}` and `/releases/tags/{tag}` or `/releases/latest`) and agree on a canonical SHA-256 `provenance_digest`.
2. **Deterministic Hard Gates**: Archived/disabled repositories, OSI license mismatches, missing or draft releases, and unreachable GitHub API responses immediately fail closed (`REJECTED` or `NEEDS_REVISION`) before LLM evaluation runs.
3. **Stage 2 — Subjective Deliverable Alignment (`gl.eq_principle.prompt_non_comparative`)**: Validators score the verified GitHub release notes and deliverable summary against the sponsor's plain-English acceptance criteria (0–100, requiring score >= 70 for `APPROVED`). Once approved, the sponsor wallet signs off once to mark the tranche `RELEASED` with an immutable audit receipt.

## Architecture

- `contracts/grant_guard.py` — Self-contained GenLayer Python Intelligent Contract (`GrantGuard`)
- `tests/test_grant_guard.py` — Offline `pytest` test suite covering slug normalization, SHA-256 provenance determinism, hard gates (archived repo, license mismatch, draft release, API 403), score threshold enforcement, and sponsor-only single-release guards
- `src/lib/genlayer.ts` — Genuine `genlayer-js` integration (`studionet` & `testnetBradbury`) with full transaction lifecycle tracking (`preparing -> signing -> pending -> accepted -> finalized`)
- `src/app/api/github-preview/route.ts` — Live public GitHub REST API pre-flight inspector computing matching SHA-256 provenance digests without requiring a wallet
- `src/app/page.tsx` — DAO Grants Workspace + Live GitHub Provenance Inspector + Wallet-Free Verified Receipt Reference Explorer

## Live Deployment (GenLayer StudioNet · Chain ID 61999)

- **Contract Address**: `0x4d1ceb51b8dd898B3501E71EBc631bfc9Ec44302`
- **Deploy Transaction**: `0x350f500a048e23a8b9c6c4ad372519b0085ed47f9de91412f62ab7ab09c72730`
- **Live Verified Seed Submission (`SUB-0001` on `genlayerlabs/genlayer-js` `v2.1.0`)**:
  - Verdict: `NEEDS_REVISION` (Score `60/100`, fail-closed below 70-point gate) — validators independently confirmed `MIT` license, active non-archived repo, and published non-draft release `v2.1.0`, while correctly flagging missing TypeScript client documentation in the release notes.
  - Provenance Digest: `add2acbdaa627a132aad1f0f5f628de0e2655f0cd2776bcbc8ae577e229cccde`
  - Receipt Digest: `c5f63b6c7f3c8b9763daffb62c6a94d1581c0058c9963e7af0200b09a642ee64`

## Quick Start

### 1. Run Contract Unit Tests
```bash
pytest tests/test_grant_guard.py -v
```

### 2. Deploy the Intelligent Contract
1. Open [GenLayer Studio](https://studio.genlayer.com/) (or use `genlayer deploy` / Shipyard).
2. Upload or paste `contracts/grant_guard.py` and deploy to **StudioNet** or **Testnet Bradbury**.
3. Copy the deployed `0x...` contract address.

### 3. Run Locally or Deploy to Vercel
```bash
npm install
cp .env.example .env.local
# Set NEXT_PUBLIC_GRANTGUARD_CONTRACT_ADDRESS=0x...
npm run dev
```

To deploy on **Vercel**:
1. Push this directory to a GitHub repository.
2. Import the repository in Vercel (Next.js is auto-detected at root).
3. Configure `NEXT_PUBLIC_GENLAYER_NETWORK=studionet` (or `testnetBradbury`) and `NEXT_PUBLIC_GRANTGUARD_CONTRACT_ADDRESS=0x...`.
4. Deploy!
