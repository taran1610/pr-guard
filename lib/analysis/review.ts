import crypto from "node:crypto";
import OpenAI from "openai";
import type { PrAnalysisContext } from "@/lib/github/types";
import { chunkDiff } from "@/lib/analysis/chunk-diff";
import {
  pullRequestReviewResultSchema,
  type PullRequestReviewResult,
  type ReviewIssue,
} from "@/lib/analysis/review-schema";
import { log } from "@/lib/logger";

const SYSTEM_PROMPT = `You are PR Guard, a senior engineer reviewing a GitHub pull request.

Return ONLY JSON (no markdown fences). Focus on real bugs, missing tests, security issues, and logic problems. Avoid nitpicks and pure style.

If uncertain, say so in the summary. Never invent exact runtime behavior.

Schema:
{
  "riskScore": 1-10,
  "summary": string,
  "issues": [{"severity":"low"|"medium"|"high","file":string,"line":number|null,"title":string,"explanation":string,"suggestedFix":string}],
  "missingTests": string[],
  "securityConcerns": string[],
  "maintainabilityNotes": string[]
}

Rules:
- Max 8 issues; prefer fewer, higher-signal items.
- line is a line number on the NEW file (right side) when confident, else null.
- suggestedFix may be empty string.`;

export type AiReviewFailure = {
  ok: false;
  error: string;
  fallbackSummary: string;
};

export type AiReviewSuccess = { ok: true; result: PullRequestReviewResult };

export type AiReviewOutcome = AiReviewSuccess | AiReviewFailure;

function getLlmApiKey(): string | null {
  return process.env.LLM_API_KEY || process.env.OPENAI_API_KEY || null;
}

function buildUserPrompt(ctx: PrAnalysisContext, chunk: { index: number; total: number; text: string }) {
  const m = ctx.metadata;
  const filesBrief = ctx.changedFiles.map((f) => `- ${f.filename} (${f.status})`).join("\n");
  const patches = ctx.changedFiles
    .filter((f) => f.patch)
    .map((f) => `### ${f.filename}\n${f.patch}`)
    .join("\n\n");
  const ctxFiles = ctx.repoContextFiles.map((f) => `### ${f.path}\n${f.content}`).join("\n\n");
  const commits = ctx.commits.map((c) => `- ${c.sha.slice(0, 7)} ${c.message}`).join("\n");

  return [
    `Repository: ${ctx.owner}/${ctx.repo}`,
    `PR #${ctx.prNumber}: ${m.title}`,
    m.authorLogin ? `Author: @${m.authorLogin}` : "Author: (unknown)",
    m.body ? `Description:\n${m.body}` : "Description: (empty)",
    "",
    `Base: ${m.baseRef} (${m.baseSha.slice(0, 7)})  Head: ${m.headRef} (${m.headSha.slice(0, 7)})`,
    "",
    "Recent commits:",
    commits,
    "",
    "Changed files:",
    filesBrief,
    "",
    "Per-file patches (may be truncated):",
    patches || "(none — rely on diff)",
    "",
    "Repo context:",
    ctxFiles || "(none)",
    "",
    `Unified diff chunk ${chunk.index + 1}/${chunk.total}:`,
    "```diff",
    chunk.text,
    "```",
  ].join("\n");
}

function extractJson(text: string): unknown {
  const trimmed = text.trim();
  const fence = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence?.[1]) {
    return JSON.parse(fence[1].trim());
  }
  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) {
    throw new Error("No JSON object found in model output");
  }
  return JSON.parse(trimmed.slice(start, end + 1));
}

function mergeChunkResults(parts: PullRequestReviewResult[]): PullRequestReviewResult {
  const riskScore = Math.max(...parts.map((p) => p.riskScore));
  const summaries = parts.map((p) => p.summary.trim()).filter(Boolean);
  const summary =
    summaries.join("\n\n") +
    "\n\n_(Merged from multiple diff chunks; verify against full PR.)_";

  const issueMap = new Map<string, ReviewIssue>();
  for (const p of parts) {
    for (const issue of p.issues) {
      const key = `${issue.file}:${issue.title}`;
      const prev = issueMap.get(key);
      if (!prev || severityRank(issue.severity) > severityRank(prev.severity)) {
        issueMap.set(key, issue);
      }
    }
  }

  const dedupe = (items: string[]) =>
    Array.from(new Set(items.map((s) => s.trim()).filter(Boolean)));

  return {
    riskScore,
    summary,
    issues: Array.from(issueMap.values()).slice(0, 8),
    missingTests: dedupe(parts.flatMap((p) => p.missingTests)),
    securityConcerns: dedupe(parts.flatMap((p) => p.securityConcerns)),
    maintainabilityNotes: dedupe(parts.flatMap((p) => p.maintainabilityNotes)),
  };
}

function severityRank(s: "low" | "medium" | "high"): number {
  switch (s) {
    case "high":
      return 3;
    case "medium":
      return 2;
    default:
      return 1;
  }
}

export function computeInputFingerprint(diffText: string): string {
  return crypto.createHash("sha256").update(diffText, "utf8").digest("hex");
}

export async function runPullRequestAiReview(ctx: PrAnalysisContext): Promise<AiReviewOutcome> {
  const apiKey = getLlmApiKey();
  if (!apiKey) {
    return {
      ok: false,
      error: "LLM_API_KEY or OPENAI_API_KEY is not set",
      fallbackSummary: "PR Guard could not run because no LLM API key is configured.",
    };
  }

  const baseURL = process.env.OPENAI_BASE_URL || process.env.LLM_BASE_URL;
  const model = process.env.OPENAI_MODEL || process.env.LLM_MODEL || "gpt-4o-mini";

  const client = new OpenAI({
    apiKey,
    baseURL: baseURL || undefined,
  });

  try {
    const chunks = chunkDiff(ctx.diffText);
    const chunkResults: PullRequestReviewResult[] = [];

    for (const chunk of chunks) {
      const userPrompt = buildUserPrompt(ctx, chunk);
      log.info("llm.review.chunk", { pr: ctx.prNumber, chunk: `${chunk.index + 1}/${chunk.total}` });

      const completion = await client.chat.completions.create({
        model,
        temperature: 0.2,
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content: userPrompt },
        ],
        response_format: { type: "json_object" },
      });

      const content = completion.choices[0]?.message?.content;
      if (!content) {
        return {
          ok: false,
          error: "Empty LLM response",
          fallbackSummary: "The model returned an empty response; please retry the scan.",
        };
      }

      let parsed: unknown;
      try {
        parsed = extractJson(content);
      } catch (e) {
        log.error("llm.review.parse_failed", { snippet: content.slice(0, 400), err: String(e) });
        return {
          ok: false,
          error: `Invalid JSON from model: ${String(e)}`,
          fallbackSummary:
            "PR Guard could not parse the model output. Try again or switch models.",
        };
      }

      const parsedResult = pullRequestReviewResultSchema.safeParse(parsed);
      if (!parsedResult.success) {
        log.warn("llm.review.validation_failed", { issues: parsedResult.error.flatten() });
        return {
          ok: false,
          error: parsedResult.error.message,
          fallbackSummary: "The model JSON did not match the expected review schema.",
        };
      }

      chunkResults.push(parsedResult.data);
    }

    const merged = chunkResults.length === 1 ? chunkResults[0]! : mergeChunkResults(chunkResults);
    return { ok: true, result: merged };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    log.error("llm.review.failed", { err: message });
    return {
      ok: false,
      error: message,
      fallbackSummary: "PR Guard hit an error while calling the LLM. Check logs and retry.",
    };
  }
}

export function pickHighestConfidenceLineComments(
  issues: ReviewIssue[],
): { path: string; line: number; body: string; side?: "LEFT" | "RIGHT"; title: string; severity: string }[] {
  const high = issues.filter(
    (i) =>
      i.severity === "high" &&
      typeof i.line === "number" &&
      Number.isFinite(i.line) &&
      i.line > 0 &&
      i.file,
  );
  const rest = issues.filter((i) => i.severity === "medium" && i.line);
  const ordered = [...high, ...rest];

  const out: { path: string; line: number; body: string; title: string; severity: string }[] = [];
  const seen = new Set<string>();
  for (const i of ordered) {
    if (out.length >= 3) break;
    if (typeof i.line !== "number") continue;
    const key = `${i.file}:${i.line}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const body = [`**${i.title}** (${i.severity})`, "", i.explanation];
    if (i.suggestedFix) {
      body.push("", "Suggested fix:", "", i.suggestedFix);
    }
    out.push({
      path: i.file,
      line: i.line,
      body: body.join("\n").slice(0, 6500),
      title: i.title,
      severity: i.severity,
    });
  }
  return out;
}
