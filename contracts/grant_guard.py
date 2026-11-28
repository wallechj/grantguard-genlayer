# { "Depends": "py-genlayer:1jb45aa8ynh2a9c9xn3b7qqh8sm5q93hwfp7jqmwsfhh8jpz09h6" }

from genlayer import *
import hashlib
import json
import re
import typing

VALID_VERDICTS = ("APPROVED", "NEEDS_REVISION", "REJECTED")
MIN_APPROVAL_SCORE = 70


def canonical_json(data: typing.Any) -> str:
    return json.dumps(data, sort_keys=True, separators=(",", ":"), ensure_ascii=True)


def sha256_hex(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def normalize_repo_slug(slug: str) -> str:
    cleaned = slug.strip().removeprefix("https://github.com/").removeprefix("http://github.com/").strip("/")
    if cleaned.endswith(".git"):
        cleaned = cleaned[:-4]
    if not re.match(r"^[A-Za-z0-9_.\-]+/[A-Za-z0-9_.\-]+$", cleaned):
        raise ValueError("repo_slug must be in 'owner/repo' format")
    return cleaned


def normalize_license(value: str) -> str:
    return (value or "ANY").strip().upper()


def parse_semver_tag(tag: str) -> typing.Optional[tuple]:
    """Parse SemVer tag (e.g. 'v1.2.3', '1.2', 'v2.0.0-rc.1+meta') into a comparable tuple."""
    cleaned = (tag or "").strip()
    m = re.match(
        r"^[vV]?(\d+)\.(\d+)(?:\.(\d+))?(?:-([0-9A-Za-z.\-]+))?(?:\+[0-9A-Za-z.\-]+)?$",
        cleaned,
    )
    if not m:
        return None
    major = int(m.group(1))
    minor = int(m.group(2))
    patch = int(m.group(3) or 0)
    prerelease_raw = m.group(4) or ""
    if not prerelease_raw:
        # Per SemVer 2.0.0, a normal release has higher precedence than a pre-release.
        return (major, minor, patch, 1, ())
    pre_parts = []
    for ident in prerelease_raw.split("."):
        if ident.isdigit():
            pre_parts.append((0, int(ident), ""))
        else:
            pre_parts.append((1, 0, ident))
    return (major, minor, patch, 0, tuple(pre_parts))


def release_meets_minimum(observed_tag: str, min_release_tag: str) -> bool:
    """Return True iff observed_tag satisfies min_release_tag (SemVer >= or exact fallback)."""
    req = (min_release_tag or "").strip()
    if not req:
        return True
    obs = (observed_tag or "").strip()
    if not obs:
        return False
    req_ver = parse_semver_tag(req)
    obs_ver = parse_semver_tag(obs)
    if req_ver is not None and obs_ver is not None:
        return obs_ver >= req_ver
    return obs == req


def parse_github_provenance(
    repo_slug: str,
    repo_body: str,
    release_body: str,
    release_status: int,
) -> dict:
    """Parse live public GitHub REST API repo + release JSON into a canonical provenance snapshot."""
    try:
        repo = json.loads(repo_body)
    except Exception as exc:
        return {
            "ok": False,
            "error": f"invalid_repo_json:{type(exc).__name__}",
            "repo_slug": repo_slug,
            "full_name": "",
            "archived": True,
            "disabled": True,
            "license_spdx": "NONE",
            "default_branch": "",
            "pushed_at": "",
            "stargazers_count": 0,
            "release_found": False,
            "release_tag": "",
            "release_draft": True,
            "release_prerelease": False,
            "release_published_at": "",
            "release_notes_excerpt": "",
            "provenance_digest": sha256_hex(f"repo_json_err|{repo_slug}"),
        }

    if not isinstance(repo, dict) or not repo.get("full_name"):
        return {
            "ok": False,
            "error": "repo_not_found",
            "repo_slug": repo_slug,
            "full_name": "",
            "archived": True,
            "disabled": True,
            "license_spdx": "NONE",
            "default_branch": "",
            "pushed_at": "",
            "stargazers_count": 0,
            "release_found": False,
            "release_tag": "",
            "release_draft": True,
            "release_prerelease": False,
            "release_published_at": "",
            "release_notes_excerpt": "",
            "provenance_digest": sha256_hex(f"repo_not_found|{repo_slug}"),
        }

    license_obj = repo.get("license") if isinstance(repo.get("license"), dict) else {}
    license_spdx = str(license_obj.get("spdx_id") or "NONE").strip().upper()

    release_found = False
    release_tag = ""
    release_draft = False
    release_prerelease = False
    release_published_at = ""
    release_notes_excerpt = ""

    if release_status == 200 and release_body:
        try:
            rel = json.loads(release_body)
            if isinstance(rel, dict) and rel.get("tag_name"):
                release_found = True
                release_tag = str(rel.get("tag_name", "")).strip()[:80]
                release_draft = bool(rel.get("draft", False))
                release_prerelease = bool(rel.get("prerelease", False))
                release_published_at = str(rel.get("published_at") or "").strip()
                release_notes_excerpt = str(rel.get("body") or "").strip()[:1200]
        except Exception:
            release_found = False

    snapshot = {
        "ok": True,
        "repo_slug": repo_slug,
        "full_name": str(repo.get("full_name", "")).strip(),
        "description": str(repo.get("description") or "").strip()[:300],
        "archived": bool(repo.get("archived", False)),
        "disabled": bool(repo.get("disabled", False)),
        "license_spdx": license_spdx,
        "default_branch": str(repo.get("default_branch") or "main").strip(),
        "pushed_at": str(repo.get("pushed_at") or "").strip(),
        "stargazers_count": int(repo.get("stargazers_count") or 0),
        "release_found": release_found,
        "release_tag": release_tag,
        "release_draft": release_draft,
        "release_prerelease": release_prerelease,
        "release_published_at": release_published_at,
        "release_notes_excerpt": release_notes_excerpt,
    }
    snapshot["provenance_digest"] = sha256_hex(canonical_json(snapshot))
    return snapshot


def evaluate_hard_gates(grant: dict, submission: dict, provenance: dict) -> dict:
    """Deterministic hard gates that MUST pass before LLM deliverable alignment can approve."""
    failed_gates = []

    if not provenance.get("ok"):
        return {
            "passed": False,
            "forced_verdict": "NEEDS_REVISION",
            "failed_gates": [f"provenance_unavailable:{provenance.get('error', 'unknown')}"],
        }

    if provenance.get("archived") or provenance.get("disabled"):
        failed_gates.append("repo_archived_or_disabled")

    req_license = normalize_license(grant.get("required_license", "ANY"))
    observed_license = normalize_license(provenance.get("license_spdx", "NONE"))
    if req_license not in ("", "ANY") and observed_license != req_license:
        failed_gates.append(f"license_mismatch:expected_{req_license}_got_{observed_license}")

    req_tag = str(grant.get("min_release_tag", "")).strip()
    submitted_tag = str(submission.get("release_tag", "")).strip()
    if req_tag or submitted_tag:
        if not provenance.get("release_found"):
            failed_gates.append("release_not_found")
        elif provenance.get("release_draft"):
            failed_gates.append("release_is_draft")
        else:
            observed_tag = str(provenance.get("release_tag", "")).strip()
            if submitted_tag and observed_tag != submitted_tag:
                failed_gates.append(
                    f"release_tag_mismatch:submitted_{submitted_tag}_observed_{observed_tag}"
                )
            if req_tag and not release_meets_minimum(observed_tag, req_tag):
                failed_gates.append(
                    f"release_below_minimum:required_{req_tag}_observed_{observed_tag}"
                )

    if not failed_gates:
        return {"passed": True, "forced_verdict": "", "failed_gates": []}

    hard_reject = any(
        g.startswith("repo_archived") or g.startswith("license_mismatch") for g in failed_gates
    )
    return {
        "passed": False,
        "forced_verdict": "REJECTED" if hard_reject else "NEEDS_REVISION",
        "failed_gates": failed_gates,
    }


def normalize_verification_output(
    raw_llm_output: str,
    hard_gates: dict,
) -> dict:
    """Normalize validator rubric output strictly with fail-closed safety guarantees."""
    if not hard_gates["passed"]:
        return {
            "verdict": hard_gates["forced_verdict"],
            "score": 0,
            "met_criteria": [],
            "missing_criteria": hard_gates["failed_gates"],
            "rationale": f"Fail-closed deterministic gate failure: {', '.join(hard_gates['failed_gates'])}.",
        }

    cleaned = (raw_llm_output or "").strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned)
        cleaned = re.sub(r"\s*```$", "", cleaned)

    try:
        parsed = json.loads(cleaned)
    except Exception:
        return {
            "verdict": "NEEDS_REVISION",
            "score": 0,
            "met_criteria": [],
            "missing_criteria": ["invalid_validator_json"],
            "rationale": "Fail-closed: validator evaluation output was not valid JSON.",
        }

    if not isinstance(parsed, dict):
        return {
            "verdict": "NEEDS_REVISION",
            "score": 0,
            "met_criteria": [],
            "missing_criteria": ["invalid_validator_payload"],
            "rationale": "Fail-closed: validator evaluation output must be a JSON object.",
        }

    try:
        score = int(parsed.get("score", 0))
    except Exception:
        score = 0
    score = max(0, min(score, 100))

    verdict = str(parsed.get("verdict", "NEEDS_REVISION")).strip().upper()
    if verdict not in VALID_VERDICTS:
        verdict = "NEEDS_REVISION"

    # Fail-closed threshold enforcement
    if verdict == "APPROVED" and score < MIN_APPROVAL_SCORE:
        verdict = "NEEDS_REVISION"

    def clean_list(val: typing.Any) -> list:
        if not isinstance(val, list):
            return []
        return [str(x).strip()[:160] for x in val[:10] if str(x).strip()]

    met = clean_list(parsed.get("met_criteria", []))
    missing = clean_list(parsed.get("missing_criteria", []))
    rationale = str(parsed.get("rationale", "")).strip()[:450]
    if not rationale:
        rationale = "Evaluated verified GitHub repository provenance against grant acceptance criteria."

    return {
        "verdict": verdict,
        "score": score,
        "met_criteria": met,
        "missing_criteria": missing,
        "rationale": rationale,
    }


class GrantGuard(gl.Contract):
    """Verifiable Open-Source Grant Release & Milestone Gatekeeper on GenLayer."""

    owner: Address
    grant_counter: u256
    submission_counter: u256
    grants: TreeMap[str, str]
    submissions: TreeMap[str, str]
    receipts: TreeMap[str, str]
    grant_ids: DynArray[str]
    submission_ids: DynArray[str]

    def __init__(self):
        self.owner = gl.message.sender_address
        self.grant_counter = u256(0)
        self.submission_counter = u256(0)

    @gl.public.write
    def create_grant(
        self,
        title: str,
        repo_slug: str,
        grantee_address: str,
        required_license: str,
        min_release_tag: str,
        tranche_amount_usd: int,
        acceptance_criteria: str,
    ) -> str:
        clean_title = title.strip()
        if not clean_title or len(clean_title) > 120:
            raise ValueError("title must be 1-120 characters")

        clean_slug = normalize_repo_slug(repo_slug)
        clean_license = normalize_license(required_license)
        clean_tag = min_release_tag.strip()[:60]
        if tranche_amount_usd <= 0 or tranche_amount_usd > 10_000_000:
            raise ValueError("tranche_amount_usd must be between 1 and 10,000,000")

        clean_criteria = acceptance_criteria.strip()
        if len(clean_criteria) < 15 or len(clean_criteria) > 1500:
            raise ValueError("acceptance_criteria must be 15-1500 characters")

        self.grant_counter = u256(int(self.grant_counter) + 1)
        grant_id = f"GRT-{int(self.grant_counter):04d}"
        sponsor = str(gl.message.sender_address)
        grantee = grantee_address.strip() or sponsor
        if not re.match(r"^0x[0-9a-fA-F]{40}$", grantee):
            raise ValueError("grantee_address must be a valid 0x EVM address or empty")

        record = {
            "grant_id": grant_id,
            "title": clean_title,
            "repo_slug": clean_slug,
            "sponsor": sponsor,
            "grantee": grantee,
            "required_license": clean_license,
            "min_release_tag": clean_tag,
            "tranche_amount_usd": int(tranche_amount_usd),
            "acceptance_criteria": clean_criteria,
            "status": "CREATED",
            "released_submission_id": "",
        }
        record["rubric_digest"] = sha256_hex(canonical_json(record))
        self.grants[grant_id] = canonical_json(record)
        self.grant_ids.append(grant_id)
        return grant_id

    @gl.public.write
    def submit_milestone(
        self,
        grant_id: str,
        release_tag: str,
        deliverable_summary: str,
        proof_url: str,
    ) -> str:
        raw_grant = self.grants.get(grant_id, "")
        if not raw_grant:
            raise ValueError(f"Grant not found: {grant_id}")
        grant = json.loads(raw_grant)
        if grant["status"] == "RELEASED" or grant.get("released_submission_id"):
            raise ValueError("Grant tranche has already been released")
        caller = str(gl.message.sender_address)
        if caller.lower() != str(grant["grantee"]).lower():
            raise ValueError("Only the recorded grantee wallet can submit milestones for this grant")

        clean_tag = release_tag.strip()[:60]
        clean_summary = deliverable_summary.strip()
        clean_proof = proof_url.strip()[:300]
        if len(clean_summary) < 15 or len(clean_summary) > 1200:
            raise ValueError("deliverable_summary must be 15-1200 characters")
        if clean_proof and not clean_proof.startswith("https://"):
            raise ValueError("proof_url must start with https://")

        self.submission_counter = u256(int(self.submission_counter) + 1)
        submission_id = f"SUB-{int(self.submission_counter):04d}"

        submission = {
            "submission_id": submission_id,
            "grant_id": grant_id,
            "repo_slug": grant["repo_slug"],
            "submitted_by": str(gl.message.sender_address),
            "release_tag": clean_tag,
            "deliverable_summary": clean_summary,
            "proof_url": clean_proof,
            "status": "SUBMITTED",
            "verdict": "",
            "score": 0,
            "failed_gates": [],
            "met_criteria": [],
            "missing_criteria": [],
            "rationale": "",
            "provenance_digest": "",
        }
        self.submissions[submission_id] = canonical_json(submission)
        self.submission_ids.append(submission_id)

        grant["status"] = "SUBMITTED"
        self.grants[grant_id] = canonical_json(grant)
        return submission_id

    @gl.public.write
    def verify_milestone(self, submission_id: str) -> str:
        raw_sub = self.submissions.get(submission_id, "")
        if not raw_sub:
            raise ValueError(f"Submission not found: {submission_id}")
        submission = json.loads(raw_sub)
        grant = json.loads(self.grants[submission["grant_id"]])
        if grant["status"] == "RELEASED" or grant.get("released_submission_id"):
            raise ValueError("Grant tranche has already been released")
        if submission["status"] != "SUBMITTED":
            raise ValueError(f"Submission {submission_id} cannot be verified ({submission['status']})")
        repo_slug = grant["repo_slug"]
        target_tag = submission["release_tag"]

        repo_api_url = f"https://api.github.com/repos/{repo_slug}"
        release_api_url = (
            f"https://api.github.com/repos/{repo_slug}/releases/tags/{target_tag}"
            if target_tag
            else f"https://api.github.com/repos/{repo_slug}/releases/latest"
        )

        # Stage 1: Independent validator fetch of public GitHub REST API under strict_eq
        def fetch_canonical_github_provenance() -> str:
            try:
                repo_resp = gl.nondet.web.get(repo_api_url)
                repo_http_status = getattr(repo_resp, "status", getattr(repo_resp, "status_code", 0))
                if repo_http_status != 200:
                    err = {
                        "ok": False,
                        "error": f"github_repo_http_{repo_http_status}",
                        "repo_slug": repo_slug,
                        "full_name": "",
                        "archived": True,
                        "disabled": True,
                        "license_spdx": "NONE",
                        "default_branch": "",
                        "pushed_at": "",
                        "stargazers_count": 0,
                        "release_found": False,
                        "release_tag": "",
                        "release_draft": True,
                        "release_prerelease": False,
                        "release_published_at": "",
                        "release_notes_excerpt": "",
                        "provenance_digest": sha256_hex(f"http_{repo_http_status}|{repo_slug}"),
                    }
                    return canonical_json(err)

                rel_status = 404
                rel_body = ""
                try:
                    rel_resp = gl.nondet.web.get(release_api_url)
                    rel_status = getattr(rel_resp, "status", getattr(rel_resp, "status_code", 0))
                    if rel_status == 200:
                        raw_rel = rel_resp.body
                        rel_body = raw_rel.decode("utf-8") if isinstance(raw_rel, (bytes, bytearray)) else str(raw_rel)
                except Exception:
                    rel_status = 500
                    rel_body = ""

                raw_repo = repo_resp.body
                repo_body_str = raw_repo.decode("utf-8") if isinstance(raw_repo, (bytes, bytearray)) else str(raw_repo)
                parsed = parse_github_provenance(
                    repo_slug=repo_slug,
                    repo_body=repo_body_str,
                    release_body=rel_body,
                    release_status=rel_status,
                )
                return canonical_json(parsed)
            except Exception as exc:
                err = {
                    "ok": False,
                    "error": f"fetch_failed:{type(exc).__name__}",
                    "repo_slug": repo_slug,
                    "full_name": "",
                    "archived": True,
                    "disabled": True,
                    "license_spdx": "NONE",
                    "default_branch": "",
                    "pushed_at": "",
                    "stargazers_count": 0,
                    "release_found": False,
                    "release_tag": "",
                    "release_draft": True,
                    "release_prerelease": False,
                    "release_published_at": "",
                    "release_notes_excerpt": "",
                    "provenance_digest": sha256_hex(f"fetch_failed|{repo_slug}"),
                }
                return canonical_json(err)

        provenance_json = gl.eq_principle.strict_eq(fetch_canonical_github_provenance)
        provenance = json.loads(provenance_json)
        hard_gates = evaluate_hard_gates(grant, submission, provenance)

        if not hard_gates["passed"]:
            evaluation = normalize_verification_output("", hard_gates)
        else:
            # Stage 2: Subjective milestone rubric evaluation with prompt_non_comparative
            def build_rubric_input() -> str:
                return canonical_json(
                    {
                        "grant": {
                            "title": grant["title"],
                            "repo_slug": grant["repo_slug"],
                            "required_license": grant["required_license"],
                            "min_release_tag": grant["min_release_tag"],
                            "tranche_amount_usd": grant["tranche_amount_usd"],
                            "acceptance_criteria": grant["acceptance_criteria"],
                        },
                        "submission": {
                            "release_tag": submission["release_tag"],
                            "deliverable_summary": submission["deliverable_summary"],
                            "proof_url": submission["proof_url"],
                        },
                        "verified_github_provenance": provenance,
                    }
                )

            task_prompt = (
                "Evaluate whether the verified public GitHub repository and release metadata fulfill "
                "the sponsor's grant acceptance_criteria. Return ONLY a strict JSON object with keys: "
                "verdict ('APPROVED' | 'NEEDS_REVISION' | 'REJECTED'), "
                "score (integer 0..100, >= 70 required for APPROVED), "
                "met_criteria (array of short strings), "
                "missing_criteria (array of short strings), "
                "and rationale (concise factual justification under 350 chars). "
                "If release notes and evidence are insufficient to verify deliverables, fail closed to NEEDS_REVISION."
            )
            criteria_prompt = (
                "- Output MUST be valid JSON with keys verdict, score, met_criteria, missing_criteria, rationale.\n"
                "- Verdict MUST be one of APPROVED, NEEDS_REVISION, REJECTED.\n"
                "- Score MUST be an integer from 0 to 100 and align with verdict (APPROVED requires score >= 70).\n"
                "- Rationale MUST reference concrete facts from verified_github_provenance and acceptance_criteria."
            )

            raw_llm = gl.eq_principle.prompt_non_comparative(
                fn=build_rubric_input,
                task=task_prompt,
                criteria=criteria_prompt,
            )
            evaluation = normalize_verification_output(raw_llm, hard_gates)

        submission["status"] = evaluation["verdict"]
        submission["verdict"] = evaluation["verdict"]
        submission["score"] = evaluation["score"]
        submission["failed_gates"] = hard_gates["failed_gates"]
        submission["met_criteria"] = evaluation["met_criteria"]
        submission["missing_criteria"] = evaluation["missing_criteria"]
        submission["rationale"] = evaluation["rationale"]
        submission["provenance_digest"] = provenance["provenance_digest"]
        self.submissions[submission_id] = canonical_json(submission)

        grant["status"] = evaluation["verdict"]
        self.grants[submission["grant_id"]] = canonical_json(grant)

        receipt = {
            "receipt_id": f"GGR-{submission_id}",
            "submission_id": submission_id,
            "grant_id": submission["grant_id"],
            "repo_slug": repo_slug,
            "verified_by": str(gl.message.sender_address),
            "verdict": evaluation["verdict"],
            "score": evaluation["score"],
            "hard_gates_passed": hard_gates["passed"],
            "failed_gates": hard_gates["failed_gates"],
            "observed_license": provenance.get("license_spdx", "NONE"),
            "observed_release_tag": provenance.get("release_tag", ""),
            "observed_pushed_at": provenance.get("pushed_at", ""),
            "met_criteria": evaluation["met_criteria"],
            "missing_criteria": evaluation["missing_criteria"],
            "rationale": evaluation["rationale"],
            "provenance_digest": provenance["provenance_digest"],
            "rubric_digest": grant["rubric_digest"],
            "tranche_amount_usd": grant["tranche_amount_usd"],
            "released": False,
        }
        receipt["receipt_digest"] = sha256_hex(canonical_json(receipt))
        self.receipts[submission_id] = canonical_json(receipt)
        return canonical_json(receipt)

    @gl.public.write
    def release_tranche(self, submission_id: str) -> str:
        raw_sub = self.submissions.get(submission_id, "")
        if not raw_sub:
            raise ValueError(f"Submission not found: {submission_id}")
        submission = json.loads(raw_sub)
        grant = json.loads(self.grants[submission["grant_id"]])
        if grant["status"] == "RELEASED" or grant.get("released_submission_id"):
            raise ValueError("Grant tranche already released")
        if submission["status"] != "APPROVED":
            raise ValueError("Only APPROVED submissions can authorize tranche release")

        caller = str(gl.message.sender_address)
        if caller.lower() != str(grant["sponsor"]).lower():
            raise ValueError("Only the grant sponsor wallet can authorize tranche release")

        submission["status"] = "RELEASED"
        self.submissions[submission_id] = canonical_json(submission)

        # Supersede any other outstanding submissions for this grant so released state is preserved
        for other_id in self.submission_ids:
            if other_id == submission_id:
                continue
            other_raw = self.submissions.get(other_id, "")
            if not other_raw:
                continue
            other = json.loads(other_raw)
            if other["grant_id"] == submission["grant_id"] and other["status"] in ("SUBMITTED", "APPROVED"):
                other["status"] = "SUPERSEDED"
                self.submissions[other_id] = canonical_json(other)

        grant["status"] = "RELEASED"
        grant["released_submission_id"] = submission_id
        self.grants[submission["grant_id"]] = canonical_json(grant)

        raw_receipt = self.receipts.get(submission_id, "")
        if raw_receipt:
            receipt = json.loads(raw_receipt)
            receipt["released"] = True
            receipt["released_by"] = caller
            self.receipts[submission_id] = canonical_json(receipt)

        return submission_id

    @gl.public.view
    def get_overview(self) -> typing.Any:
        return {
            "owner": str(self.owner),
            "total_grants": int(self.grant_counter),
            "total_submissions": int(self.submission_counter),
        }

    @gl.public.view
    def list_grants(self) -> typing.Any:
        out = []
        for gid in self.grant_ids:
            raw = self.grants.get(gid, "")
            if raw:
                out.append(json.loads(raw))
        return out

    @gl.public.view
    def get_grant(self, grant_id: str) -> typing.Any:
        raw = self.grants.get(grant_id, "")
        return json.loads(raw) if raw else {}

    @gl.public.view
    def list_submissions(self) -> typing.Any:
        out = []
        for sid in self.submission_ids:
            raw = self.submissions.get(sid, "")
            if raw:
                out.append(json.loads(raw))
        return out

    @gl.public.view
    def get_submission(self, submission_id: str) -> typing.Any:
        raw = self.submissions.get(submission_id, "")
        return json.loads(raw) if raw else {}

    @gl.public.view
    def get_receipt(self, submission_id: str) -> typing.Any:
        raw = self.receipts.get(submission_id, "")
        return json.loads(raw) if raw else {}
