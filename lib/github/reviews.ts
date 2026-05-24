import type { Octokit } from "@octokit/rest";
import type { PullRequestReviewResult } from "@/lib/analysis/review-schema";
import { log } from "@/lib/logger";

export type ReviewLineComment = {
  path: string;
  line: number;
  body: string;
  side?: "LEFT" | "RIGHT";
};

function buildSummaryBody(result: PullRequestReviewResult): string {
  const lines: string[] = [];
  lines.push("## PR Guard review");
  lines.push("");
  lines.push(`**Risk score:** ${result.riskScore}/10`);
  lines.push("");
  lines.push("### Summary");
  lines.push(result.summary.trim());
  if (result.securityConcerns.length) {
    lines.push("");
    lines.push("### Security");
    for (const s of result.securityConcerns) {
      lines.push(`- ${s}`);
    }
  }
  if (result.missingTests.length) {
    lines.push("");
    lines.push("### Missing tests");
    for (const s of result.missingTests) {
      lines.push(`- ${s}`);
    }
  }
  if (result.maintainabilityNotes.length) {
    lines.push("");
    lines.push("### Maintainability");
    for (const s of result.maintainabilityNotes) {
      lines.push(`- ${s}`);
    }
  }
  lines.push("");
  lines.push(
    "_PR Guard uses an LLM and can be wrong. Treat this as a second pair of eyes, not a gate._",
  );
  return lines.join("\n");
}

export async function postPullRequestGithubReview(params: {
  octokit: Octokit;
  owner: string;
  repo: string;
  prNumber: number;
  headSha: string;
  result: PullRequestReviewResult;
  lineComments: ReviewLineComment[];
}): Promise<{ reviewId: number; commentPayloads: ReviewLineComment[] } | null> {
  const summaryBody = buildSummaryBody(params.result);
  const comments = params.lineComments.slice(0, 3).map((c) => ({
    path: c.path,
    line: c.line,
    side: (c.side ?? "RIGHT") as "LEFT" | "RIGHT",
    body: c.body.slice(0, 6000),
  }));

  try {
    const { data } = await params.octokit.pulls.createReview({
      owner: params.owner,
      repo: params.repo,
      pull_number: params.prNumber,
      commit_id: params.headSha,
      event: "COMMENT",
      body: summaryBody,
      comments: comments.length ? comments : undefined,
    });
    log.info("github.review.posted", { reviewId: data.id, inline: comments.length });
    return { reviewId: data.id, commentPayloads: params.lineComments.slice(0, 3) };
  } catch (e) {
    log.error("github.review.create_failed", { err: String(e) });
    try {
      const { data } = await params.octokit.pulls.createReview({
        owner: params.owner,
        repo: params.repo,
        pull_number: params.prNumber,
        commit_id: params.headSha,
        event: "COMMENT",
        body: summaryBody,
      });
      return { reviewId: data.id, commentPayloads: [] };
    } catch (e2) {
      log.error("github.review.fallback_failed", { err: String(e2) });
      return null;
    }
  }
}
