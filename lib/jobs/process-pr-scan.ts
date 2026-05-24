import { ScanStatus } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import {
  computeInputFingerprint,
  pickHighestConfidenceLineComments,
  runPullRequestAiReview,
} from "@/lib/analysis/review";
import { buildPrAnalysisContext } from "@/lib/github/build-pr-analysis-context";
import { getInstallationOctokit } from "@/lib/github/auth";
import { postPullRequestGithubReview } from "@/lib/github/reviews";
import { log } from "@/lib/logger";

function parseFullName(fullName: string): { owner: string; repo: string } {
  const [owner, repo] = fullName.split("/");
  if (!owner || !repo) {
    throw new Error(`Invalid fullName: ${fullName}`);
  }
  return { owner, repo };
}

export async function processPullRequestScan(scanId: string): Promise<void> {
  const scan = await prisma.pullRequestScan.findUnique({
    where: { id: scanId },
    include: { repository: { include: { installation: true } } },
  });

  if (!scan) {
    log.warn("scan.not_found", { scanId });
    return;
  }

  if (scan.status === ScanStatus.COMPLETED) {
    log.info("scan.already_completed", { scanId });
    return;
  }

  const installationId = scan.repository.installation.githubInstallationId;
  const { owner, repo } = parseFullName(scan.repository.fullName);

  await prisma.pullRequestScan.update({
    where: { id: scanId },
    data: {
      status: ScanStatus.PROCESSING,
      attempts: { increment: 1 },
    },
  });

  try {
    const octokit = getInstallationOctokit(installationId);
    const ctx = await buildPrAnalysisContext(octokit, owner, repo, scan.prNumber);
    const fp = computeInputFingerprint(ctx.diffText);

    const duplicateDiff = await prisma.pullRequestScan.findFirst({
      where: {
        repositoryId: scan.repositoryId,
        prNumber: scan.prNumber,
        status: ScanStatus.COMPLETED,
        inputFingerprint: fp,
        headSha: { not: scan.headSha },
      },
      orderBy: { updatedAt: "desc" },
    });

    if (duplicateDiff) {
      log.info("scan.skip_duplicate_diff_fingerprint", {
        scanId,
        previousScanId: duplicateDiff.id,
      });
      await prisma.pullRequestScan.update({
        where: { id: scanId },
        data: {
          status: ScanStatus.SKIPPED,
          inputFingerprint: fp,
          summary:
            "Skipped posting: identical diff fingerprint to a previous completed scan for this PR.",
          riskScore: duplicateDiff.riskScore,
          issuesJson: duplicateDiff.issuesJson ?? undefined,
          missingTests: duplicateDiff.missingTests ?? undefined,
          securityConcerns: duplicateDiff.securityConcerns ?? undefined,
          maintainabilityNotes: duplicateDiff.maintainabilityNotes ?? undefined,
        },
      });
      return;
    }

    const outcome = await runPullRequestAiReview(ctx);

    if (!outcome.ok) {
      await prisma.pullRequestScan.update({
        where: { id: scanId },
        data: {
          status: ScanStatus.FAILED,
          errorMessage: outcome.error,
          summary: outcome.fallbackSummary,
          inputFingerprint: fp,
        },
      });
      return;
    }

    const analysis = outcome.result;
    const linePicks = pickHighestConfidenceLineComments(analysis.issues);
    const lineComments = linePicks.map((c) => ({
      path: c.path,
      line: c.line,
      body: c.body,
      side: "RIGHT" as const,
    }));

    const posted = await postPullRequestGithubReview({
      octokit,
      owner,
      repo,
      prNumber: scan.prNumber,
      headSha: scan.headSha,
      result: analysis,
      lineComments,
    });

    await prisma.reviewComment.deleteMany({ where: { scanId } });

    if (!posted) {
      await prisma.pullRequestScan.update({
        where: { id: scanId },
        data: {
          status: ScanStatus.FAILED,
          riskScore: analysis.riskScore,
          summary: analysis.summary,
          issuesJson: analysis.issues as object,
          missingTests: analysis.missingTests as object,
          securityConcerns: analysis.securityConcerns as object,
          maintainabilityNotes: analysis.maintainabilityNotes as object,
          rawModelOutput: analysis as object,
          inputFingerprint: fp,
          errorMessage: "GitHub review API failed after successful analysis.",
        },
      });
      return;
    }

    if (posted.commentPayloads.length) {
      await prisma.reviewComment.createMany({
        data: posted.commentPayloads.map((c, idx) => {
          const meta = linePicks[idx];
          return {
            scanId,
            path: c.path,
            line: c.line,
            body: c.body,
            severity: meta?.severity ?? null,
            title: meta?.title ?? null,
            githubCommentId: null,
          };
        }),
      });
    }

    await prisma.pullRequestScan.update({
      where: { id: scanId },
      data: {
        status: ScanStatus.COMPLETED,
        riskScore: analysis.riskScore,
        summary: analysis.summary,
        issuesJson: analysis.issues as object,
        missingTests: analysis.missingTests as object,
        securityConcerns: analysis.securityConcerns as object,
        maintainabilityNotes: analysis.maintainabilityNotes as object,
        rawModelOutput: analysis as object,
        githubReviewId: posted.reviewId,
        inputFingerprint: fp,
        errorMessage: null,
      },
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    log.error("scan.process_failed", { scanId, message });
    await prisma.pullRequestScan.update({
      where: { id: scanId },
      data: {
        status: ScanStatus.FAILED,
        errorMessage: message,
      },
    });
  }
}
