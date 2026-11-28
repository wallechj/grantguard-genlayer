"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  ExternalLink,
  FileBadge2,
  GitBranch,
  Lock,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import {
  connectWallet,
  formatError,
  isValidContractAddress,
  NETWORK_OPTIONS,
  NetworkKey,
  readGrantGuard,
  TxLifecycleState,
  writeGrantGuard,
} from "@/lib/genlayer";
import { CanonicalGitHubProvenance } from "@/lib/canonical";
import {
  GrantRecord,
  REPO_PRESETS,
  SAMPLE_VERIFIED_RECEIPTS,
  SubmissionRecord,
  VerificationReceipt,
} from "@/lib/demo-data";

type ActiveTab = "workspace" | "inspector" | "receipts";

const DEFAULT_CONTRACT =
  process.env.NEXT_PUBLIC_GRANTGUARD_CONTRACT_ADDRESS ||
  "0xEC1484c4707323ED6428962233088057Db54908f";
const DEFAULT_NETWORK =
  (process.env.NEXT_PUBLIC_GENLAYER_NETWORK as NetworkKey) || "studionet";

export default function GrantGuardPage() {
  const [activeTab, setActiveTab] = useState<ActiveTab>("workspace");
  const [network, setNetwork] = useState<NetworkKey>(DEFAULT_NETWORK);
  const [contractAddress, setContractAddress] = useState<string>(DEFAULT_CONTRACT);
  const [walletAddress, setWalletAddress] = useState<`0x${string}` | null>(null);
  const [walletError, setWalletError] = useState("");

  // On-chain state
  const [grants, setGrants] = useState<GrantRecord[]>([]);
  const [submissions, setSubmissions] = useState<SubmissionRecord[]>([]);
  const [selectedReceipt, setSelectedReceipt] = useState<VerificationReceipt | null>(null);
  const [loadingChain, setLoadingChain] = useState(false);
  const [chainError, setChainError] = useState("");

  // Transaction lifecycle
  const [txState, setTxState] = useState<TxLifecycleState>({
    stage: "idle",
    action: "",
    message: "Ready to interact with GenLayer GrantGuard contract.",
  });

  // Create Grant form
  const [title, setTitle] = useState(REPO_PRESETS[0].title);
  const [repoSlug, setRepoSlug] = useState(REPO_PRESETS[0].repoSlug);
  const [granteeAddress, setGranteeAddress] = useState("");
  const [requiredLicense, setRequiredLicense] = useState(REPO_PRESETS[0].license);
  const [minReleaseTag, setMinReleaseTag] = useState("");
  const [trancheUsd, setTrancheUsd] = useState(15000);
  const [criteria, setCriteria] = useState(REPO_PRESETS[0].criteria);

  // Submit Milestone form
  const [subGrantId, setSubGrantId] = useState("GRT-0001");
  const [subReleaseTag, setSubReleaseTag] = useState("");
  const [subSummary, setSubSummary] = useState(
    "Published open-source release meeting license, changelog, and developer SDK requirements."
  );
  const [subProofUrl, setSubProofUrl] = useState(
    "https://github.com/genlayerlabs/genlayer-js/releases"
  );

  // Live GitHub Provenance Inspector
  const [inspectRepo, setInspectRepo] = useState(REPO_PRESETS[0].repoSlug);
  const [inspectTag, setInspectTag] = useState("");
  const [inspectLoading, setInspectLoading] = useState(false);
  const [inspectError, setInspectError] = useState("");
  const [inspectResult, setInspectResult] = useState<CanonicalGitHubProvenance | null>(null);

  const hasValidContract = isValidContractAddress(contractAddress);

  const refreshChainState = useCallback(async () => {
    if (!isValidContractAddress(contractAddress)) return;
    setLoadingChain(true);
    setChainError("");
    try {
      const [fetchedGrants, fetchedSubs] = await Promise.all([
        readGrantGuard<GrantRecord[]>(network, contractAddress, "list_grants"),
        readGrantGuard<SubmissionRecord[]>(network, contractAddress, "list_submissions"),
      ]);
      setGrants(Array.isArray(fetchedGrants) ? fetchedGrants : []);
      setSubmissions(Array.isArray(fetchedSubs) ? fetchedSubs : []);
      if (Array.isArray(fetchedGrants) && fetchedGrants.length > 0) {
        setSubGrantId(fetchedGrants[fetchedGrants.length - 1].grant_id);
      }
    } catch (err) {
      setChainError(
        err instanceof Error ? err.message : "Failed to read GrantGuard contract state."
      );
    } finally {
      setLoadingChain(false);
    }
  }, [contractAddress, network]);

  useEffect(() => {
    if (hasValidContract) {
      void refreshChainState();
    }
  }, [hasValidContract, refreshChainState]);

  async function handleConnectWallet() {
    setWalletError("");
    try {
      const acct = await connectWallet();
      setWalletAddress(acct);
      if (!granteeAddress) setGranteeAddress(acct);
    } catch (err) {
      setWalletError(err instanceof Error ? err.message : "Wallet connection failed.");
    }
  }

  async function runContractWrite(
    functionName: string,
    args: unknown[],
    actionLabel: string
  ) {
    if (!isValidContractAddress(contractAddress)) {
      setTxState({
        stage: "error",
        action: actionLabel,
        message: "Enter a valid 0x... deployed GrantGuard contract address first.",
      });
      return;
    }
    if (!walletAddress) {
      setTxState({
        stage: "error",
        action: actionLabel,
        message: "Connect your wallet to sign GenLayer transactions.",
      });
      return;
    }
    try {
      await writeGrantGuard({
        network,
        contractAddress,
        account: walletAddress,
        functionName,
        args,
        actionLabel,
        onProgress: setTxState,
      });
      await refreshChainState();
    } catch (err) {
      setTxState({
        stage: "error",
        action: actionLabel,
        message: formatError(err, "Transaction failed."),
      });
    }
  }

  async function handleViewReceipt(submissionId: string) {
    if (!isValidContractAddress(contractAddress)) return;
    try {
      const receipt = await readGrantGuard<VerificationReceipt>(
        network,
        contractAddress,
        "get_receipt",
        [submissionId]
      );
      if (receipt && receipt.receipt_id) {
        setSelectedReceipt(receipt);
      }
    } catch (err) {
      setChainError(err instanceof Error ? err.message : "Failed to fetch receipt.");
    }
  }

  async function handleGitHubInspect(repo = inspectRepo, tag = inspectTag) {
    setInspectLoading(true);
    setInspectError("");
    setInspectResult(null);
    try {
      const qs = new URLSearchParams({ repo });
      if (tag.trim()) qs.set("tag", tag.trim());
      const res = await fetch(`/api/github-preview?${qs.toString()}`);
      const data = await res.json();
      if (!res.ok || data.error) {
        setInspectError(data.error || "Failed to fetch live GitHub provenance.");
      } else {
        setInspectResult(data as CanonicalGitHubProvenance);
      }
    } catch (err) {
      setInspectError(err instanceof Error ? err.message : "Network error.");
    } finally {
      setInspectLoading(false);
    }
  }

  const badgeStyle = (status: string) => {
    switch (status) {
      case "APPROVED":
      case "RELEASED":
        return "bg-emerald-500/15 text-emerald-300 border-emerald-500/40";
      case "NEEDS_REVISION":
        return "bg-amber-500/15 text-amber-300 border-amber-500/40";
      case "REJECTED":
        return "bg-rose-500/15 text-rose-300 border-rose-500/40";
      case "SUPERSEDED":
        return "bg-slate-500/15 text-slate-300 border-slate-500/40";
      default:
        return "bg-indigo-500/15 text-indigo-300 border-indigo-500/40";
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      {/* Header */}
      <header className="border-b border-slate-800 bg-slate-950/90 backdrop-blur sticky top-0 z-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <img
              src="/logo.png"
              alt="GrantGuard"
              className="w-10 h-10 rounded-xl border border-indigo-500/30"
            />
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg font-bold tracking-tight text-white">GrantGuard</h1>
                <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
                  GenLayer DAO Governance
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Verifiable Open-Source Release &amp; Milestone Gatekeeper on GenLayer
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={network}
              onChange={(e) => setNetwork(e.target.value as NetworkKey)}
              className="text-xs bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-200 focus:outline-none focus:border-indigo-400"
            >
              {NETWORK_OPTIONS.map((opt) => (
                <option key={opt.key} value={opt.key}>
                  {opt.label}
                </option>
              ))}
            </select>

            <input
              type="text"
              value={contractAddress}
              onChange={(e) => setContractAddress(e.target.value.trim())}
              placeholder="0x... Deployed GrantGuard Contract"
              className="text-xs font-mono bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 w-64 text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-indigo-400"
            />

            <button
              onClick={handleConnectWallet}
              className="inline-flex items-center gap-2 text-xs font-semibold px-3.5 py-2 rounded-lg bg-indigo-500 hover:bg-indigo-400 text-white transition cursor-pointer"
            >
              <Wallet className="w-3.5 h-3.5" />
              {walletAddress
                ? `${walletAddress.slice(0, 6)}...${walletAddress.slice(-4)}`
                : "Connect Wallet"}
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        {walletError && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{walletError}</span>
          </div>
        )}

        {/* Architecture Strip */}
        <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
            <div className="flex items-center gap-2 text-indigo-400 text-xs font-semibold uppercase tracking-wider">
              <GitBranch className="w-4 h-4" />
              Stage 1 · Live GitHub Provenance
            </div>
            <p className="mt-2 text-xs text-slate-300 leading-relaxed">
              Validators independently query GitHub REST API via{" "}
              <code className="text-indigo-300">gl.nondet.web.get</code> and agree on canonical
              repository + release provenance under{" "}
              <code className="text-indigo-300">gl.eq_principle.strict_eq</code>.
            </p>
          </div>
          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
            <div className="flex items-center gap-2 text-cyan-400 text-xs font-semibold uppercase tracking-wider">
              <Lock className="w-4 h-4" />
              Deterministic Hard Gates
            </div>
            <p className="mt-2 text-xs text-slate-300 leading-relaxed">
              Archived repos, wrong OSI licenses, missing/draft releases, or GitHub API failures
              immediately fail closed to <code className="text-rose-300">REJECTED</code> or{" "}
              <code className="text-amber-300">NEEDS_REVISION</code> before LLM rubric scoring.
            </p>
          </div>
          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
            <div className="flex items-center gap-2 text-emerald-400 text-xs font-semibold uppercase tracking-wider">
              <Award className="w-4 h-4" />
              Stage 2 · Rubric Consensus &amp; Release
            </div>
            <p className="mt-2 text-xs text-slate-300 leading-relaxed">
              Validators score deliverables (0–100) using{" "}
              <code className="text-emerald-300">gl.eq_principle.prompt_non_comparative</code>{" "}
              (score &ge; 70 required). Sponsors sign off once to finalize tranche release.
            </p>
          </div>
        </section>

        {/* Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
          <div className="flex gap-2">
            {[
              { id: "workspace", label: "DAO Grants Workspace", icon: Award },
              { id: "inspector", label: "Live GitHub Provenance Inspector (No Wallet)", icon: GitBranch },
              { id: "receipts", label: "Verified Receipts & Hard Gates", icon: FileBadge2 },
            ].map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id as ActiveTab)}
                  className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition cursor-pointer ${
                    active
                      ? "bg-indigo-500/20 text-indigo-300 border border-indigo-500/40"
                      : "bg-slate-900 text-slate-400 border border-slate-800 hover:text-slate-200"
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {tab.label}
                </button>
              );
            })}
          </div>

          {hasValidContract && (
            <button
              onClick={() => void refreshChainState()}
              disabled={loadingChain}
              className="inline-flex items-center gap-1.5 text-xs text-slate-300 hover:text-white px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-900 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingChain ? "animate-spin" : ""}`} />
              Sync Chain State
            </button>
          )}
        </div>

        {/* Transaction Lifecycle Banner */}
        {txState.stage !== "idle" && (
          <div
            className={`rounded-2xl border p-4 text-xs space-y-2 ${
              txState.stage === "error"
                ? "border-rose-500/40 bg-rose-500/10 text-rose-200"
                : txState.stage === "finalized"
                ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-200"
                : "border-indigo-500/40 bg-indigo-500/10 text-indigo-200"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-semibold flex items-center gap-2">
                {txState.stage === "finalized" ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                ) : txState.stage === "error" ? (
                  <ShieldAlert className="w-4 h-4 text-rose-400" />
                ) : (
                  <RefreshCw className="w-4 h-4 animate-spin text-indigo-400" />
                )}
                <span>
                  {txState.action} — <span className="uppercase">{txState.stage}</span>
                </span>
              </div>
              {txState.hash && (
                <span className="font-mono text-[11px] bg-slate-950/60 px-2 py-0.5 rounded">
                  tx: {txState.hash}
                </span>
              )}
            </div>
            <p>{txState.message}</p>
            <div className="grid grid-cols-5 gap-1.5 pt-1">
              {(["preparing", "signing", "pending", "accepted", "finalized"] as const).map(
                (step, idx) => {
                  const stages = ["preparing", "signing", "pending", "accepted", "finalized"];
                  const currentIdx = stages.indexOf(txState.stage);
                  const reached = currentIdx >= idx && txState.stage !== "error";
                  return (
                    <div
                      key={step}
                      className={`text-center py-1 rounded text-[10px] font-medium uppercase ${
                        reached
                          ? "bg-indigo-500/35 text-indigo-100"
                          : "bg-slate-900/70 text-slate-500"
                      }`}
                    >
                      {step}
                    </div>
                  );
                }
              )}
            </div>
          </div>
        )}

        {/* TAB 1: WORKSPACE */}
        {activeTab === "workspace" && (
          <div className="space-y-6">
            {!hasValidContract && (
              <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-100 space-y-1.5">
                <div className="font-semibold flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-400" />
                  Contract Address Not Configured Yet
                </div>
                <p className="text-amber-200/90">
                  Deploy <code className="font-mono">contracts/grant_guard.py</code> on GenLayer
                  Studio or Testnet Bradbury and paste the <code className="font-mono">0x...</code>{" "}
                  address in the top bar (or set{" "}
                  <code className="font-mono">NEXT_PUBLIC_GRANTGUARD_CONTRACT_ADDRESS</code>). You
                  can inspect real GitHub repository provenance &amp; SHA-256 digests immediately in
                  the{" "}
                  <button
                    onClick={() => setActiveTab("inspector")}
                    className="underline font-semibold text-white cursor-pointer"
                  >
                    Live GitHub Provenance Inspector
                  </button>{" "}
                  tab without a wallet.
                </p>
              </div>
            )}

            {chainError && (
              <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
                {chainError}
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Create Grant */}
              <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-bold text-white">1. Sponsor: Create Grant Milestone</h2>
                  <div className="flex gap-1.5">
                    {REPO_PRESETS.map((p) => (
                      <button
                        key={p.label}
                        type="button"
                        onClick={() => {
                          setTitle(p.title);
                          setRepoSlug(p.repoSlug);
                          setRequiredLicense(p.license);
                          setCriteria(p.criteria);
                        }}
                        className="text-[11px] px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <label className="space-y-1">
                    <span className="text-slate-400">Grant Title</span>
                    <input
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-slate-100"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-400">GitHub Repo (owner/repo)</span>
                    <input
                      value={repoSlug}
                      onChange={(e) => setRepoSlug(e.target.value)}
                      className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 font-mono text-slate-100"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                  <label className="space-y-1">
                    <span className="text-slate-400">Required License</span>
                    <select
                      value={requiredLicense}
                      onChange={(e) => setRequiredLicense(e.target.value)}
                      className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2 py-2 text-slate-100"
                    >
                      <option value="MIT">MIT</option>
                      <option value="APACHE-2.0">Apache-2.0</option>
                      <option value="GPL-3.0">GPL-3.0</option>
                      <option value="ANY">ANY</option>
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-400">Release Tag (opt)</span>
                    <input
                      value={minReleaseTag}
                      onChange={(e) => setMinReleaseTag(e.target.value)}
                      placeholder="latest"
                      className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2 py-2 font-mono text-slate-100"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-400">Tranche (USD)</span>
                    <input
                      type="number"
                      min={1}
                      value={trancheUsd}
                      onChange={(e) => setTrancheUsd(Number(e.target.value))}
                      className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2 py-2 text-slate-100"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-400">Grantee Wallet</span>
                    <input
                      value={granteeAddress}
                      onChange={(e) => setGranteeAddress(e.target.value)}
                      placeholder="0x... (opt)"
                      className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2 py-2 font-mono text-slate-100"
                    />
                  </label>
                </div>

                <label className="block space-y-1 text-xs">
                  <span className="text-slate-400">Acceptance Criteria Rubric</span>
                  <textarea
                    rows={3}
                    value={criteria}
                    onChange={(e) => setCriteria(e.target.value)}
                    className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-slate-100"
                  />
                </label>

                <button
                  onClick={() =>
                    void runContractWrite(
                      "create_grant",
                      [
                        title,
                        repoSlug,
                        granteeAddress,
                        requiredLicense,
                        minReleaseTag,
                        trancheUsd,
                        criteria,
                      ],
                      "Create Grant Milestone"
                    )
                  }
                  className="w-full py-2.5 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white text-xs font-bold transition cursor-pointer"
                >
                  Sign &amp; Publish Grant Milestone On-Chain
                </button>
              </div>

              {/* Submit Milestone */}
              <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 space-y-4">
                <h2 className="text-sm font-bold text-white">2. Grantee: Submit Release Evidence</h2>
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <label className="space-y-1">
                    <span className="text-slate-400">Grant ID</span>
                    <input
                      value={subGrantId}
                      onChange={(e) => setSubGrantId(e.target.value)}
                      placeholder="GRT-0001"
                      className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 font-mono text-slate-100"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-400">Release Tag (blank = latest)</span>
                    <input
                      value={subReleaseTag}
                      onChange={(e) => setSubReleaseTag(e.target.value)}
                      placeholder="e.g. v1.0.0"
                      className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 font-mono text-slate-100"
                    />
                  </label>
                </div>

                <label className="block space-y-1 text-xs">
                  <span className="text-slate-400">Public Proof URL (optional)</span>
                  <input
                    value={subProofUrl}
                    onChange={(e) => setSubProofUrl(e.target.value)}
                    className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 font-mono text-slate-100"
                  />
                </label>

                <label className="block space-y-1 text-xs">
                  <span className="text-slate-400">Deliverable Summary</span>
                  <textarea
                    rows={3}
                    value={subSummary}
                    onChange={(e) => setSubSummary(e.target.value)}
                    className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-slate-100"
                  />
                </label>

                <button
                  onClick={() =>
                    void runContractWrite(
                      "submit_milestone",
                      [subGrantId, subReleaseTag, subSummary, subProofUrl],
                      "Submit Milestone Deliverable"
                    )
                  }
                  className="w-full py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold transition cursor-pointer"
                >
                  Submit Milestone for Validator Verification
                </button>

                <div className="pt-3 border-t border-slate-800 space-y-2">
                  <div className="text-xs font-semibold text-slate-300">
                    Registered Grants ({grants.length})
                  </div>
                  {grants.length === 0 ? (
                    <p className="text-xs text-slate-500">
                      No on-chain grants loaded yet. Deploy and configure contract address or create one above.
                    </p>
                  ) : (
                    <div className="space-y-2 max-h-44 overflow-y-auto pr-1">
                      {grants.map((g) => (
                        <div
                          key={g.grant_id}
                          className="rounded-xl bg-slate-950/80 border border-slate-800 p-3 text-xs flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="font-semibold text-white flex items-center gap-2">
                              <span>
                                {g.grant_id} · {g.title}
                              </span>
                              <span
                                className={`px-1.5 py-0.5 rounded-full border text-[10px] font-semibold ${badgeStyle(
                                  g.status
                                )}`}
                              >
                                {g.status}
                              </span>
                            </div>
                            <div className="font-mono text-[11px] text-slate-400 truncate">
                              {g.repo_slug} · {g.required_license}
                              {g.min_release_tag ? ` · >= ${g.min_release_tag}` : ""} · $
                              {g.tranche_amount_usd.toLocaleString()}
                            </div>
                          </div>
                          <button
                            onClick={() => setSubGrantId(g.grant_id)}
                            className="shrink-0 text-[11px] px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-indigo-300 cursor-pointer"
                          >
                            Select
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Submissions & Verification */}
            <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 space-y-4">
              <h2 className="text-sm font-bold text-white">
                3. Multi-Validator Verification &amp; Tranche Sign-Off ({submissions.length})
              </h2>

              {submissions.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No milestone submissions on this contract yet. Submit a milestone above, then run
                  GenLayer multi-validator verification.
                </p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {submissions.map((s) => (
                    <div
                      key={s.submission_id}
                      className="rounded-xl border border-slate-800 bg-slate-950/80 p-4 space-y-3 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-bold text-white">
                          {s.submission_id} ({s.grant_id}) · {s.repo_slug}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full border text-[11px] font-semibold ${badgeStyle(
                            s.status
                          )}`}
                        >
                          {s.status} {s.score > 0 ? `(${s.score}/100)` : ""}
                        </span>
                      </div>
                      <p className="text-slate-300">{s.deliverable_summary}</p>
                      {s.rationale && (
                        <div className="rounded-lg bg-slate-900 p-2.5 text-slate-300 border border-slate-800">
                          <span className="text-slate-400 font-semibold">Consensus Rationale: </span>
                          {s.rationale}
                        </div>
                      )}
                      <div className="flex flex-wrap gap-2 pt-1">
                        {s.status === "SUBMITTED" && (
                          <button
                            onClick={() =>
                              void runContractWrite(
                                "verify_milestone",
                                [s.submission_id],
                                `Verify ${s.submission_id}`
                              )
                            }
                            className="px-3 py-1.5 rounded-lg bg-indigo-500 hover:bg-indigo-400 text-white font-semibold cursor-pointer"
                          >
                            Run Multi-Validator Verification
                          </button>
                        )}
                        {s.status === "APPROVED" && (
                          <button
                            onClick={() =>
                              void runContractWrite(
                                "release_tranche",
                                [s.submission_id],
                                `Release Tranche ${s.submission_id}`
                              )
                            }
                            className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold cursor-pointer"
                          >
                            Sponsor: Authorize Tranche Release
                          </button>
                        )}
                        {s.provenance_digest && (
                          <button
                            onClick={() => void handleViewReceipt(s.submission_id)}
                            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                          >
                            View Receipt
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {selectedReceipt && (
                <div className="rounded-xl border border-indigo-500/30 bg-indigo-950/20 p-4 space-y-2 text-xs">
                  <div className="font-bold text-indigo-300">
                    On-Chain Verification Receipt · {selectedReceipt.receipt_id}
                  </div>
                  <pre className="overflow-x-auto font-mono text-[11px] text-slate-200 bg-slate-950/90 p-3 rounded-lg">
                    {JSON.stringify(selectedReceipt, null, 2)}
                  </pre>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 2: LIVE GITHUB PROVENANCE INSPECTOR */}
        {activeTab === "inspector" && (
          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6 space-y-5">
            <div className="space-y-1">
              <h2 className="text-base font-bold text-white">
                Live GitHub Provenance &amp; SHA-256 Parity Inspector
              </h2>
              <p className="text-xs text-slate-400">
                Fetch real public GitHub REST API repository &amp; release metadata right now (no
                wallet required) and inspect the exact canonical provenance snapshot &amp; SHA-256
                digest verified inside <code className="text-indigo-300">contracts/grant_guard.py</code>.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              {REPO_PRESETS.map((p) => (
                <button
                  key={p.label}
                  onClick={() => {
                    setInspectRepo(p.repoSlug);
                    setInspectTag("");
                    void handleGitHubInspect(p.repoSlug, "");
                  }}
                  className="text-xs px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                >
                  Inspect {p.repoSlug}
                </button>
              ))}
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <input
                value={inspectRepo}
                onChange={(e) => setInspectRepo(e.target.value)}
                placeholder="owner/repo"
                className="flex-1 rounded-xl bg-slate-950 border border-slate-700 px-3.5 py-2.5 text-xs font-mono text-slate-100"
              />
              <input
                value={inspectTag}
                onChange={(e) => setInspectTag(e.target.value)}
                placeholder="Optional tag (blank = latest)"
                className="sm:w-52 rounded-xl bg-slate-950 border border-slate-700 px-3.5 py-2.5 text-xs font-mono text-slate-100"
              />
              <button
                onClick={() => void handleGitHubInspect()}
                disabled={inspectLoading}
                className="px-5 py-2.5 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {inspectLoading ? "Fetching GitHub..." : "Fetch & Hash Provenance"}
              </button>
            </div>

            {inspectError && (
              <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
                {inspectError}
              </div>
            )}

            {inspectResult && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div className="rounded-xl bg-slate-950 border border-slate-800 p-3">
                    <div className="text-slate-400">Repository</div>
                    <div className="font-bold text-white mt-1 truncate">
                      {inspectResult.full_name}
                    </div>
                  </div>
                  <div className="rounded-xl bg-slate-950 border border-slate-800 p-3">
                    <div className="text-slate-400">OSI License</div>
                    <div className="font-bold text-emerald-300 mt-1">
                      {inspectResult.license_spdx}
                    </div>
                  </div>
                  <div className="rounded-xl bg-slate-950 border border-slate-800 p-3">
                    <div className="text-slate-400">Release Tag</div>
                    <div className="font-bold text-cyan-300 mt-1">
                      {inspectResult.release_found ? inspectResult.release_tag : "No release"}
                    </div>
                  </div>
                  <div className="rounded-xl bg-slate-950 border border-slate-800 p-3">
                    <div className="text-slate-400">Archived Gate</div>
                    <div
                      className={`font-bold mt-1 ${
                        inspectResult.archived ? "text-rose-400" : "text-emerald-300"
                      }`}
                    >
                      {inspectResult.archived ? "ARCHIVED (FAIL)" : "ACTIVE (PASS)"}
                    </div>
                  </div>
                </div>

                <div className="rounded-xl bg-slate-950 border border-indigo-500/30 p-3 text-xs">
                  <div className="text-slate-400 mb-1">Canonical SHA-256 Provenance Digest</div>
                  <div className="font-mono text-indigo-300 break-all">
                    {inspectResult.provenance_digest}
                  </div>
                </div>

                <pre className="rounded-xl bg-slate-950 border border-slate-800 p-4 text-[11px] font-mono text-slate-300 overflow-x-auto max-h-80">
                  {JSON.stringify(inspectResult, null, 2)}
                </pre>
              </div>
            )}
          </div>
        )}

        {/* TAB 3: VERIFIED RECEIPTS */}
        {activeTab === "receipts" && (
          <div className="space-y-4">
            <div className="rounded-xl border border-indigo-500/30 bg-indigo-500/10 p-4 text-xs text-indigo-100">
              <strong>Wallet-Free Reviewer Reference:</strong> The cards below demonstrate all three
              verification paths of <code className="font-mono">GrantGuard</code> (
              <code className="font-mono">APPROVED</code>, fail-closed{" "}
              <code className="font-mono">NEEDS_REVISION</code> below score 70, and deterministic
              hard-gate <code className="font-mono">REJECTED</code> on license mismatch). These are
              clearly labeled simulation references separate from live contract state.
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              {SAMPLE_VERIFIED_RECEIPTS.map((r) => (
                <div
                  key={r.receipt_id}
                  className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 space-y-3 text-xs flex flex-col justify-between"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-bold text-white">{r.receipt_id}</span>
                      <span
                        className={`px-2 py-0.5 rounded-full border text-[11px] font-semibold ${badgeStyle(
                          r.verdict
                        )}`}
                      >
                        {r.verdict}
                      </span>
                    </div>
                    <div className="font-semibold text-slate-200">{r.repo_slug}</div>
                    <p className="text-slate-400 leading-relaxed">{r.rationale}</p>
                    <div className="grid grid-cols-2 gap-2">
                      <div className="rounded-lg bg-slate-950 p-2 border border-slate-800">
                        <div className="text-[10px] text-slate-500 uppercase">Rubric Score</div>
                        <div className="font-bold text-indigo-300 mt-0.5">{r.score} / 100</div>
                      </div>
                      <div className="rounded-lg bg-slate-950 p-2 border border-slate-800">
                        <div className="text-[10px] text-slate-500 uppercase">Hard Gates</div>
                        <div
                          className={`font-bold mt-0.5 flex items-center gap-1 ${
                            r.hard_gates_passed ? "text-emerald-300" : "text-rose-300"
                          }`}
                        >
                          <ShieldCheck className="w-3.5 h-3.5" />
                          {r.hard_gates_passed ? "PASSED" : "FAILED"}
                        </div>
                      </div>
                    </div>
                  </div>
                  <div className="pt-3 border-t border-slate-800 space-y-1 font-mono text-[10px] text-slate-500">
                    <div className="truncate">provenance: {r.provenance_digest}</div>
                    <div className="truncate">receipt: {r.receipt_digest}</div>
                    <div className="flex items-center justify-between pt-1">
                      <span>Tranche: ${r.tranche_amount_usd.toLocaleString()}</span>
                      <a
                        href="https://github.com/genlayerlabs/genlayer-js"
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-indigo-400 hover:underline"
                      >
                        GitHub <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
