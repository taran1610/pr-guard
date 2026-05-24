import { z } from "zod";

export const reviewIssueSchema = z.object({
  severity: z.enum(["low", "medium", "high"]),
  file: z.string(),
  line: z.number().nullable(),
  title: z.string(),
  explanation: z.string(),
  suggestedFix: z.string(),
});

export const pullRequestReviewResultSchema = z.object({
  riskScore: z.number().min(1).max(10),
  summary: z.string(),
  issues: z.array(reviewIssueSchema),
  missingTests: z.array(z.string()),
  securityConcerns: z.array(z.string()),
  maintainabilityNotes: z.array(z.string()),
});

export type ReviewIssue = z.infer<typeof reviewIssueSchema>;
export type PullRequestReviewResult = z.infer<typeof pullRequestReviewResultSchema>;
