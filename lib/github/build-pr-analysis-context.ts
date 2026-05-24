import type { Octokit } from "@octokit/rest";
import type { PrAnalysisContext } from "@/lib/github/types";
import { fetchPullRequestDiff } from "@/lib/github/fetch-pull-request-diff";
import { fetchPullRequestFiles } from "@/lib/github/fetch-pull-request-files";
import { fetchPullRequestMetadata } from "@/lib/github/fetch-pull-request-metadata";
import { fetchRepoContext } from "@/lib/github/fetch-repo-context";

export async function buildPrAnalysisContext(
  octokit: Octokit,
  owner: string,
  repo: string,
  prNumber: number,
): Promise<PrAnalysisContext> {
  const metadata = await fetchPullRequestMetadata(octokit, owner, repo, prNumber);
  const [changedFiles, diffText] = await Promise.all([
    fetchPullRequestFiles(octokit, owner, repo, prNumber),
    fetchPullRequestDiff(octokit, owner, repo, prNumber),
  ]);

  const { data: commits } = await octokit.pulls.listCommits({
    owner,
    repo,
    pull_number: prNumber,
    per_page: 30,
  });

  const commitSummaries = commits.map((c) => ({
    message: c.commit.message.split("\n")[0] ?? c.commit.message,
    sha: c.sha,
  }));

  const repoContextFiles = await fetchRepoContext(
    octokit,
    owner,
    repo,
    metadata.headSha,
    changedFiles,
  );

  return {
    owner,
    repo,
    prNumber,
    metadata,
    commits: commitSummaries,
    changedFiles,
    diffText,
    repoContextFiles,
  };
}
