# GrantGuard — Verifiable Open-Source Release & Milestone Gatekeeper on GenLayer

**GrantGuard** is a GenLayer Intelligent Contract and full-stack Next.js dApp that brings transparent, fail-closed milestone verification to DAO grants, ecosystem funds, and open-source bounties.

## Why GenLayer? (The Trust Problem)

DAO treasuries and grant programs distribute millions in milestone tranches, yet milestone review remains slow, opaque, and subjective—while standard smart contracts cannot inspect real GitHub repositories, open-source licenses, or release notes.

GrantGuard solves this with a two-stage GenLayer consensus pipeline:
1. **Stage 1 — Live GitHub Provenance Consensus (`gl.eq_principle.strict_eq` + `gl.nondet.web.get`)**: Independent validators fetch public GitHub REST API metadata (`/repos/{owner}/{repo}` and `/releases/tags/{tag}` or `/releases/latest`) and agree on a canonical SHA-256 `provenance_digest`.
2. **Deterministic Hard Gates & Access Control**:
   - **Grantee-Only Submission**: `submit_milestone` enforces `sender == grant.grantee` (case-insensitive EVM address match).
   - **Minimum Release Enforcement (`min_release_tag`)**: SemVer comparison (including pre-release `<` stable precedence, with exact-match fallback for non-SemVer tags) blocks releases below `grant.min_release_tag` (`release_below_minimum`).
   - **Repository & Release Safety**: Archived/disabled repositories, OSI license mismatches, missing or draft releases, and unreachable GitHub API responses immediately fail closed (`REJECTED` or `NEEDS_REVISION`) before LLM evaluation runs.
   - **Irreversible Single-Release Lock**: Once `release_tranche` finalizes a grant as `RELEASED`, all other outstanding `SUBMITTED`/`APPROVED` submissions for that grant are marked `SUPERSEDED`, and neither `verify_milestone`, `release_tranche`, nor `submit_milestone` can reopen or re-release the grant.
3. **Stage 2 — Subjective Deliverable Alignment (`gl.eq_principle.prompt_non_comparative`)**: Validators score the verified GitHub release notes and deliverable summary against the sponsor's plain-English acceptance criteria (0–100, requiring score >= 70 for `APPROVED`). Once approved, the sponsor wallet signs off once to mark the tranche `RELEASED` with an immutable audit receipt.

## Architecture

- `contracts/grant_guard.py` — Self-contained GenLayer Python Intelligent Contract (`GrantGuard`)
- `tests/test_grant_guard.py` — Offline zero-dependency (`python3 tests/test_grant_guard.py` / `pytest`) test suite (**13 tests**) covering slug normalization, SHA-256 provenance determinism, hard gates (archived repo, license mismatch, draft release, below-minimum SemVer/prerelease release tags, API 403), score threshold enforcement, grantee-only milestone submission, and irreversible single-release preservation across multiple outstanding submissions
- `src/lib/genlayer.ts` — Genuine `genlayer-js` integration (`studionet` & `testnetBradbury`) with full transaction lifecycle tracking (`preparing -> signing -> pending -> accepted -> finalized`)
- `src/app/api/github-preview/route.ts` — Live public GitHub REST API pre-flight inspector computing matching SHA-256 provenance digests without requiring a wallet
- `src/app/page.tsx` — DAO Grants Workspace + Live GitHub Provenance Inspector + Wallet-Free Verified Receipt Reference Explorer

## Live Deployment (GenLayer StudioNet · Chain ID 61999)

- **Contract Address**: `0xEC1484c4707323ED6428962233088057Db54908f` ([Studio Explorer](https://explorer-studio.genlayer.com/address/0xEC1484c4707323ED6428962233088057Db54908f))
- **Deploy Transaction**: `0x9bbcd03d7276ad7c310bfd055816681c87bae192ab9d861ff56aeee3ab329804` (`MAJORITY_AGREE / SUCCESS`)
- **Live Verified Seed Grant (`GRT-0001` on `genlayerlabs/genlayer-js`, `MIT`, `min_release_tag = v2.0.0`)**:
  - **Unauthorized Caller Guard (Negative Test)**: `0x17aee177533d732d697b18eb9d633cbbe01cdeb28c62bc26f0a5a4870f2e0a6a` (`MAJORITY_AGREE / ERROR` — non-grantee `submit_milestone` rejected).
  - **Below-Minimum Release Gate (`SUB-0001`, `v0.18.0 < v2.0.0`)**: `0xc0fce87d9c4173734edbcec4fb254965f9abe0f76fdab4b410d1974b87af354f` -> fail-closed `NEEDS_REVISION` (`0/100`, `failed_gates: ["release_below_minimum:required_v2.0.0_observed_v0.18.0"]`).
  - **Qualifying Release Approval & Tranche Release (`SUB-0002`, `v2.1.0 >= v2.0.0`)**: verified `APPROVED` (`100/100`, TX `0x75a2076d5d4f70dc725336470a08c73babd471e4686a0412364cd87aa973505a`) and released by sponsor (`0x619573eb15ac64d6cd7d8394cf5b243cc4f208ffdfe7ed7be88d89b4edf5b05d`), automatically marking outstanding `SUB-0003` as `SUPERSEDED`.
  - **Post-Release Lock Guard (Negative Test)**: calling `verify_milestone("SUB-0003")` after `GRT-0001` was released reverted on-chain (`0xa4c2a18e530e283514220669cb0e0a9b63c900b8b1f2d62dee1e1eacbe7a5059`, `MAJORITY_AGREE / ERROR`), preserving `GRT-0001` in `RELEASED`.

## Quick Start

### 1. Run Contract Unit Tests
```bash
python3 tests/test_grant_guard.py
# or: pytest tests/test_grant_guard.py -v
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
