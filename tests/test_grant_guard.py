from contextlib import contextmanager
import importlib.util
import json
import sys
import types
from pathlib import Path


@contextmanager
def raises(expected_exc):
    try:
        yield
    except expected_exc:
        return
    raise AssertionError(f"Expected {expected_exc.__name__} to be raised")


def load_grant_guard_module(
    repo_status=200,
    repo_body="{}",
    release_status=200,
    release_body="{}",
    llm_output="{}",
):
    genlayer_mod = types.ModuleType("genlayer")

    class _MockContract:
        pass

    class _MockTreeMap(dict):
        def __class_getitem__(cls, item):
            return cls

    class _MockDynArray(list):
        def __class_getitem__(cls, item):
            return cls

    class _MockAddress(str):
        pass

    class _MockU256(int):
        pass

    class _MockResponse:
        def __init__(self, status, body_str):
            self.status = status
            self.body = body_str.encode("utf-8")

    state = {
        "sender": "0xAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
        "repo_status": repo_status,
        "repo_body": repo_body,
        "release_status": release_status,
        "release_body": release_body,
        "llm_output": llm_output,
    }

    def mock_get(url):
        if "/releases/" in url:
            return _MockResponse(state["release_status"], state["release_body"])
        return _MockResponse(state["repo_status"], state["repo_body"])

    gl_ns = types.SimpleNamespace()
    gl_ns.Contract = _MockContract
    gl_ns.public = types.SimpleNamespace(write=lambda fn: fn, view=lambda fn: fn)
    gl_ns.message = types.SimpleNamespace(sender_address=_MockAddress(state["sender"]))
    gl_ns.nondet = types.SimpleNamespace(web=types.SimpleNamespace(get=mock_get))
    gl_ns.eq_principle = types.SimpleNamespace(
        strict_eq=lambda fn: fn(),
        prompt_non_comparative=lambda fn, task, criteria: (fn(), state["llm_output"])[1],
    )

    genlayer_mod.gl = gl_ns
    genlayer_mod.TreeMap = _MockTreeMap
    genlayer_mod.DynArray = _MockDynArray
    genlayer_mod.Address = _MockAddress
    genlayer_mod.u256 = _MockU256

    sys.modules["genlayer"] = genlayer_mod

    contract_path = Path(__file__).resolve().parents[1] / "contracts" / "grant_guard.py"
    spec = importlib.util.spec_from_file_location("grant_guard_contract", contract_path)
    module = importlib.util.module_from_spec(spec)
    assert spec and spec.loader
    spec.loader.exec_module(module)
    return module, state, gl_ns


def instantiate_contract(module):
    c = module.GrantGuard()
    c.grants = {}
    c.submissions = {}
    c.receipts = {}
    c.grant_ids = []
    c.submission_ids = []
    return c


SAMPLE_REPO_OK = json.dumps(
    {
        "full_name": "genlayerlabs/genlayer-js",
        "description": "TypeScript SDK for GenLayer Intelligent Contracts",
        "archived": False,
        "disabled": False,
        "license": {"spdx_id": "MIT"},
        "default_branch": "main",
        "pushed_at": "2026-11-20T12:00:00Z",
        "stargazers_count": 420,
    }
)

SAMPLE_RELEASE_OK = json.dumps(
    {
        "tag_name": "v1.0.0",
        "draft": False,
        "prerelease": False,
        "published_at": "2026-11-20T12:05:00Z",
        "body": "## v1.0.0\n- Full TypeScript SDK support\n- Transaction lifecycle helpers\n- 100% passing unit tests",
    }
)


def test_normalize_repo_slug():
    mod, _, _ = load_grant_guard_module()
    assert mod.normalize_repo_slug("https://github.com/genlayerlabs/genlayer-js.git") == "genlayerlabs/genlayer-js"
    assert mod.normalize_repo_slug("owner/repo") == "owner/repo"
    with raises(ValueError):
        mod.normalize_repo_slug("invalid_slug_without_slash")


def test_parse_github_provenance_deterministic_digest():
    mod, _, _ = load_grant_guard_module()
    p1 = mod.parse_github_provenance("genlayerlabs/genlayer-js", SAMPLE_REPO_OK, SAMPLE_RELEASE_OK, 200)
    p2 = mod.parse_github_provenance("genlayerlabs/genlayer-js", SAMPLE_REPO_OK, SAMPLE_RELEASE_OK, 200)
    assert p1["ok"] is True
    assert p1["license_spdx"] == "MIT"
    assert p1["release_tag"] == "v1.0.0"
    assert p1["provenance_digest"] == p2["provenance_digest"]
    assert len(p1["provenance_digest"]) == 64


def test_full_approved_milestone_and_sponsor_release():
    llm_ok = json.dumps(
        {
            "verdict": "APPROVED",
            "score": 92,
            "met_criteria": ["MIT license verified", "v1.0.0 release published with changelog"],
            "missing_criteria": [],
            "rationale": "Verified v1.0.0 non-draft release on MIT-licensed active repository meeting all deliverables.",
        }
    )
    mod, state, gl_ns = load_grant_guard_module(200, SAMPLE_REPO_OK, 200, SAMPLE_RELEASE_OK, llm_ok)
    c = instantiate_contract(mod)

    gid = c.create_grant(
        "GenLayer TypeScript SDK v1.0",
        "genlayerlabs/genlayer-js",
        "0xBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB",
        "MIT",
        "v1.0.0",
        15000,
        "Ship non-draft v1.0.0 release under MIT license with transaction lifecycle helpers and unit test docs.",
    )
    assert gid == "GRT-0001"

    sid = c.submit_milestone(
        gid,
        "v1.0.0",
        "Published v1.0.0 release including TypeScript SDK and lifecycle polling utilities.",
        "https://github.com/genlayerlabs/genlayer-js/releases/tag/v1.0.0",
    )
    assert sid == "SUB-0001"

    receipt = json.loads(c.verify_milestone(sid))
    assert receipt["verdict"] == "APPROVED"
    assert receipt["score"] == 92
    assert receipt["hard_gates_passed"] is True
    assert receipt["released"] is False

    # Non-sponsor cannot release tranche
    gl_ns.message.sender_address = "0xBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB"
    with raises(ValueError):
        c.release_tranche(sid)

    # Sponsor releases tranche once
    gl_ns.message.sender_address = state["sender"]
    c.release_tranche(sid)
    assert c.get_grant(gid)["status"] == "RELEASED"
    assert c.get_receipt(sid)["released"] is True

    # Double release blocked
    with raises(ValueError):
        c.release_tranche(sid)


def test_hard_gate_rejects_wrong_license():
    llm_ok = json.dumps({"verdict": "APPROVED", "score": 95, "met_criteria": ["all"], "missing_criteria": [], "rationale": "ok"})
    mod, _, _ = load_grant_guard_module(200, SAMPLE_REPO_OK, 200, SAMPLE_RELEASE_OK, llm_ok)
    c = instantiate_contract(mod)
    gid = c.create_grant(
        "Apache-2.0 Required Grant",
        "genlayerlabs/genlayer-js",
        "",
        "Apache-2.0",
        "v1.0.0",
        5000,
        "Repository must use Apache-2.0 open-source license and ship v1.0.0 release.",
    )
    sid = c.submit_milestone(gid, "v1.0.0", "Submitting v1.0.0 release for verification.", "")
    receipt = json.loads(c.verify_milestone(sid))
    assert receipt["verdict"] == "REJECTED"
    assert receipt["hard_gates_passed"] is False
    assert any("license_mismatch" in g for g in receipt["failed_gates"])


def test_hard_gate_rejects_archived_repo():
    archived_repo = json.loads(SAMPLE_REPO_OK)
    archived_repo["archived"] = True
    mod, _, _ = load_grant_guard_module(200, json.dumps(archived_repo), 200, SAMPLE_RELEASE_OK, '{"verdict":"APPROVED","score":90}')
    c = instantiate_contract(mod)
    gid = c.create_grant(
        "Active Repo Grant",
        "genlayerlabs/genlayer-js",
        "",
        "MIT",
        "v1.0.0",
        5000,
        "Must be an actively maintained repository shipping v1.0.0.",
    )
    sid = c.submit_milestone(gid, "v1.0.0", "Submitting milestone on archived repo.", "")
    receipt = json.loads(c.verify_milestone(sid))
    assert receipt["verdict"] == "REJECTED"
    assert "repo_archived_or_disabled" in receipt["failed_gates"]


def test_hard_gate_blocks_missing_or_draft_release():
    draft_rel = json.loads(SAMPLE_RELEASE_OK)
    draft_rel["draft"] = True
    mod, _, _ = load_grant_guard_module(200, SAMPLE_REPO_OK, 200, json.dumps(draft_rel), '{"verdict":"APPROVED","score":90}')
    c = instantiate_contract(mod)
    gid = c.create_grant(
        "Release Gate Grant",
        "genlayerlabs/genlayer-js",
        "",
        "MIT",
        "v1.0.0",
        8000,
        "Must ship public non-draft v1.0.0 release.",
    )
    sid = c.submit_milestone(gid, "v1.0.0", "Submitting draft release for milestone.", "")
    receipt = json.loads(c.verify_milestone(sid))
    assert receipt["verdict"] == "NEEDS_REVISION"
    assert "release_is_draft" in receipt["failed_gates"]


def test_low_score_cannot_approve_fail_closed():
    low_score_llm = json.dumps(
        {
            "verdict": "APPROVED",
            "score": 55,
            "met_criteria": ["Tag exists"],
            "missing_criteria": ["Missing test documentation"],
            "rationale": "Score below 70 threshold.",
        }
    )
    mod, _, _ = load_grant_guard_module(200, SAMPLE_REPO_OK, 200, SAMPLE_RELEASE_OK, low_score_llm)
    c = instantiate_contract(mod)
    gid = c.create_grant(
        "Threshold Guard Grant",
        "genlayerlabs/genlayer-js",
        "",
        "MIT",
        "v1.0.0",
        10000,
        "Deliver complete documentation, changelog, and test suite in v1.0.0.",
    )
    sid = c.submit_milestone(gid, "v1.0.0", "Submitted partial deliverables for threshold check.", "")
    receipt = json.loads(c.verify_milestone(sid))
    assert receipt["verdict"] == "NEEDS_REVISION"
    assert receipt["score"] == 55


def test_github_api_403_rate_limit_fails_closed():
    mod, _, _ = load_grant_guard_module(403, '{"message":"rate limit exceeded"}', 403, "", '{"verdict":"APPROVED","score":99}')
    c = instantiate_contract(mod)
    gid = c.create_grant(
        "Rate Limit Resilience Grant",
        "genlayerlabs/genlayer-js",
        "",
        "MIT",
        "v1.0.0",
        10000,
        "Verify public repository metadata and release tag cleanly.",
    )
    sid = c.submit_milestone(gid, "v1.0.0", "Submitting milestone while API returns 403.", "")
    receipt = json.loads(c.verify_milestone(sid))
    assert receipt["verdict"] == "NEEDS_REVISION"
    assert receipt["score"] == 0
    assert any("github_repo_http_403" in g for g in receipt["failed_gates"])


def test_malformed_llm_output_fails_closed():
    mod, _, _ = load_grant_guard_module(200, SAMPLE_REPO_OK, 200, SAMPLE_RELEASE_OK, "not json response")
    c = instantiate_contract(mod)
    gid = c.create_grant(
        "JSON Guard Grant",
        "genlayerlabs/genlayer-js",
        "",
        "MIT",
        "v1.0.0",
        4000,
        "Deliver release notes and SDK package under MIT license.",
    )
    sid = c.submit_milestone(gid, "v1.0.0", "Testing fail-closed behavior on malformed LLM output.", "")
    receipt = json.loads(c.verify_milestone(sid))
    assert receipt["verdict"] == "NEEDS_REVISION"
    assert "invalid_validator_json" in receipt["missing_criteria"]


if __name__ == "__main__":
    passed = 0
    for name, fn in sorted(globals().items()):
        if name.startswith("test_") and callable(fn):
            fn()
            print(f"PASS {name}")
            passed += 1
    print(f"\nAll {passed} GrantGuard tests passed.")
