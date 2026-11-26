import { NextRequest, NextResponse } from "next/server";
import { buildCanonicalGitHubProvenance } from "@/lib/canonical";

const SLUG_REGEX = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

export async function GET(request: NextRequest) {
  const rawSlug = request.nextUrl.searchParams.get("repo")?.trim() ?? "";
  const tag = request.nextUrl.searchParams.get("tag")?.trim() ?? "";

  const slug = rawSlug
    .replace(/^https?:\/\/github\.com\//, "")
    .replace(/\.git$/, "")
    .replace(/^\/+|\/+$/g, "");

  if (!SLUG_REGEX.test(slug)) {
    return NextResponse.json(
      { error: "Provide a valid public GitHub repository in owner/repo format." },
      { status: 400 }
    );
  }

  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "GrantGuard-GenLayer-Inspector/1.0",
  };

  try {
    const repoRes = await fetch(`https://api.github.com/repos/${slug}`, {
      headers,
      cache: "no-store",
    });

    if (!repoRes.ok) {
      return NextResponse.json(
        {
          ok: false,
          error: `GitHub API returned HTTP ${repoRes.status} for ${slug}`,
        },
        { status: repoRes.status === 404 ? 404 : 502 }
      );
    }

    const repoData = (await repoRes.json()) as Record<string, unknown>;

    const releaseUrl = tag
      ? `https://api.github.com/repos/${slug}/releases/tags/${encodeURIComponent(tag)}`
      : `https://api.github.com/repos/${slug}/releases/latest`;

    let releaseData: Record<string, unknown> | null = null;
    try {
      const relRes = await fetch(releaseUrl, { headers, cache: "no-store" });
      if (relRes.ok) {
        releaseData = (await relRes.json()) as Record<string, unknown>;
      }
    } catch {
      releaseData = null;
    }

    const canonical = await buildCanonicalGitHubProvenance({
      repoSlug: slug,
      repo: repoData,
      release: releaseData,
    });

    return NextResponse.json(canonical);
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : "Failed to fetch GitHub provenance.",
      },
      { status: 502 }
    );
  }
}
