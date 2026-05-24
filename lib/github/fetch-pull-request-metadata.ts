import type { Octokit } from "@octokit/rest";
import type { PullRequestMetadata } from "@/lib/github/types";

export async function fetchPullRequestMetadata(
  octokit: Octokit,
  owner: string,
  repo: string,
  prNumber: number,
): Promise<PullRequestMetadata> {
  const { data: pr } = await octokit.pulls.get({
    owner,
    repo,
    pull_number: prNumber,
  });

  const authorLogin =
    pr.user && "login" in pr.user && typeof pr.user.login === "string"
      ? pr.user.login
      : null;

  return {
    number: pr.number,
    title: pr.title,
    body: pr.body,
    authorLogin,
    headSha: pr.head.sha,
    baseSha: pr.base.sha,
    headRef: pr.head.ref,
    baseRef: pr.base.ref,
  };
}
