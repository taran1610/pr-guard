import type { Octokit } from "@octokit/rest";
import type { PullRequestChangedFile } from "@/lib/github/types";

const MAX_PATCH_CHARS = 20_000;

function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  return `${text.slice(0, max)}\n\n… truncated (${text.length - max} patch chars omitted)`;
}

export async function fetchPullRequestFiles(
  octokit: Octokit,
  owner: string,
  repo: string,
  prNumber: number,
): Promise<PullRequestChangedFile[]> {
  const files = await octokit.paginate(octokit.pulls.listFiles, {
    owner,
    repo,
    pull_number: prNumber,
    per_page: 100,
  });

  return files.map((f) => ({
    filename: f.filename,
    status: f.status,
    patch: f.patch ? truncate(f.patch, MAX_PATCH_CHARS) : undefined,
  }));
}
