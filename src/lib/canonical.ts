export interface CanonicalGitHubProvenance {
  ok: boolean;
  error?: string;
  repo_slug: string;
  full_name: string;
  description: string;
  archived: boolean;
  disabled: boolean;
  license_spdx: string;
  default_branch: string;
  pushed_at: string;
  stargazers_count: number;
  release_found: boolean;
  release_tag: string;
  release_draft: boolean;
  release_prerelease: boolean;
  release_published_at: string;
  release_notes_excerpt: string;
  provenance_digest: string;
}

export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return "[" + value.map((item) => canonicalJson(item)).join(",") + "]";
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return (
    "{" +
    keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`).join(",") +
    "}"
  );
}

export async function sha256Hex(input: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(input);
  const hashBuffer = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function buildCanonicalGitHubProvenance(params: {
  repoSlug: string;
  repo: Record<string, unknown>;
  release: Record<string, unknown> | null;
}): Promise<CanonicalGitHubProvenance> {
  const { repoSlug, repo, release } = params;
  const licenseObj = (
    repo.license && typeof repo.license === "object" ? repo.license : {}
  ) as Record<string, unknown>;

  const releaseFound = Boolean(release && typeof release.tag_name === "string" && release.tag_name);

  const snapshot = {
    ok: true,
    repo_slug: repoSlug,
    full_name: String(repo.full_name ?? "").trim(),
    description: String(repo.description ?? "").trim().slice(0, 300),
    archived: Boolean(repo.archived),
    disabled: Boolean(repo.disabled),
    license_spdx: String(licenseObj.spdx_id ?? "NONE").trim().toUpperCase(),
    default_branch: String(repo.default_branch ?? "main").trim(),
    pushed_at: String(repo.pushed_at ?? "").trim(),
    stargazers_count: Number(repo.stargazers_count ?? 0),
    release_found: releaseFound,
    release_tag: releaseFound ? String(release?.tag_name ?? "").trim().slice(0, 80) : "",
    release_draft: releaseFound ? Boolean(release?.draft) : false,
    release_prerelease: releaseFound ? Boolean(release?.prerelease) : false,
    release_published_at: releaseFound ? String(release?.published_at ?? "").trim() : "",
    release_notes_excerpt: releaseFound ? String(release?.body ?? "").trim().slice(0, 1200) : "",
  };

  const provenance_digest = await sha256Hex(canonicalJson(snapshot));
  return { ...snapshot, provenance_digest };
}
