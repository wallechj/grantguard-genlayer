# GenLayer Portal Submission Guide — GrantGuard

以下内容可直接复制填写到 `https://portal.genlayer.foundation/submit-contribution`（选择 **开发者 → Projects**）。

---

## 01 基本信息
- **标志 (Logo)**：上传 `public/logo.png`（512×512 PNG）
- **项目名称**：`GrantGuard`
- **主标签**：`治理`（Governance）
- **标签 1 / 标签 2**：选择主标签下最贴近的两个子主题（例如 DAO 治理 / 拨款与金库管理）

---

## 02 项目摘要（一句话简介，<= 180 字符）
```text
Verifiable open-source grant milestone gatekeeper on GenLayer combining live GitHub REST API hard gates with multi-validator rubric consensus and immutable release receipts.
```
（长度：174 字符）

---

## 03 项目概览（描述，<= 1000 字符）
```text
GrantGuard solves opaque milestone reviews for DAO grants. Standard smart contracts cannot verify whether a grantee shipped an active, properly licensed GitHub release matching plain-English deliverables.

GrantGuard pairs deterministic gates with AI consensus in contracts/grant_guard.py:
1. Live GitHub Provenance: Validators independently query public GitHub REST API repo and release endpoints via gl.nondet.web.get and agree on a SHA-256 provenance_digest under gl.eq_principle.strict_eq.
2. Fail-Closed Hard Gates: Archived repos, OSI license mismatches, draft/missing releases, or API errors block approval before LLM scoring.
3. Rubric Consensus & Sign-Off: Validators score deliverables (0-100) via gl.eq_principle.prompt_non_comparative (score >= 70 for APPROVED). Sponsors authorize release once (RELEASED), sealing an audit receipt.

Includes a Next.js + genlayer-js app with tx lifecycle tracking, a wallet-free live GitHub inspector, and offline tests.
```
（长度：<= 1000 字符）

---

## 04 演示视频（选填）
- 可录制 1 分钟操作录屏发布到 YouTube 或 X，填写直达帖子链接（加分项）。

---

## 05 使用步骤（可分 4 步填写）

### 步骤 1
- **标题**：`Inspect Live GitHub Provenance (No Wallet Needed)`
- **操作说明**：
```text
Open the GrantGuard web app and switch to the "Live GitHub Provenance Inspector" tab. Click a preset (e.g., genlayerlabs/genlayer-js) or enter any public owner/repo to fetch live GitHub API metadata, inspect license/archive/release gates, and verify the canonical SHA-256 provenance digest matching contracts/grant_guard.py.
```

### 步骤 2
- **标题**：`Connect Wallet & Publish a Grant Milestone`
- **操作说明**：
```text
Select GenLayer StudioNet (or Testnet Bradbury), enter the deployed GrantGuard contract address (pre-filled via env), and connect an EVM wallet. In "DAO Grants Workspace", choose a preset or customize repo_slug, required OSI license, tranche USD amount, and acceptance criteria, then click "Sign & Publish Grant Milestone On-Chain".
```

### 步骤 3
- **标题**：`Submit Deliverable & Run Multi-Validator Verification`
- **操作说明**：
```text
Select the created Grant ID (e.g., GRT-0001), enter a release tag (or leave blank for latest) and deliverable summary, and click "Submit Milestone for Validator Verification". Once finalized, click "Run Multi-Validator Verification" on the submission card and watch the Preparing -> Signing -> Pending -> Accepted -> Finalized lifecycle tracker.
```

### 步骤 4
- **标题**：`Inspect Receipt & Authorize Tranche Release`
- **操作说明**：
```text
Click "View Receipt" to audit the immutable Verification Receipt (verdict, rubric score, hard-gate results, provenance_digest, receipt_digest). For APPROVED submissions, the sponsor wallet can click "Sponsor: Authorize Tranche Release" to finalize RELEASED status (double-release is rejected on-chain). Reviewers can also inspect all three outcomes without a wallet under "Verified Receipts & Hard Gates".
```

---

## 06 审核验证
- **预期验证结果（<= 500 字符）**：
```text
1) Opening the site auto-loads live StudioNet state (GRT-0001 and SUB-0001) from 0x4d1ceb51b8dd898B3501E71EBc631bfc9Ec44302 showing real fail-closed consensus verdict NEEDS_REVISION (60/100) on genlayerlabs/genlayer-js v2.1.0 (viewable via "View Receipt" without a wallet). 2) Live GitHub Provenance Inspector hashes live repo/release JSON matching contracts/grant_guard.py. 3) Wallet users can create grants, submit milestones, and run verify_milestone(). 4) Offline tests pass 9/9.
```
- **合约链接 1（可选）**：`https://genlayer-explorer.vercel.app/address/0x4d1ceb51b8dd898B3501E71EBc631bfc9Ec44302`

---

## 07 项目链接 & 证明材料
- **网站（必填）**：`https://grantguard-genlayer.vercel.app`
- **GITHUB**：`https://github.com/wallechj/grantguard-genlayer`
- **证明材料（必填 GitHub Repository）**：`https://github.com/wallechj/grantguard-genlayer`
