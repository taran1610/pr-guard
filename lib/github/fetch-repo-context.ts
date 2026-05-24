import type { Octokit } from "@octokit/rest";
import type { PullRequestChangedFile, RepoContextFile } from "@/lib/github/types";
import { log } from "@/lib/logger";

const MAX_FILE_CHARS = 40_000;
const MAX_TEST_SNIPPET = 25_000;

const CONTEXT_FILES = [
  "package.json",
  "pnpm-lock.yaml",
  "yarn.lock",
  "package-lock.json",
  "README.md",
  "README.MD",
  "tsconfig.json",
  "next.config.js",
  "next.config.mjs",
  "next.config.ts",
  "vercel.json",
  "turbo.json",
  ".eslintrc.cjs",
  "eslint.config.mjs",
  "vitest.config.ts",
  "jest.config.js",
];

function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  return `${text.slice(0, max)}\n\n… truncated (${text.length - max} chars omitted)`;
}

export async function fetchRepoContext(
  octokit: Octokit,
  owner: string,
  repo: string,
  ref: string,
  changedFiles: PullRequestChangedFile[],
): Promise<RepoContextFile[]> {
  const out: RepoContextFile[] = [];

  async function tryGetContent(path: string, maxChars: number) {
    try {
      const { data } = await octokit.repos.getContent({
        owner,
        repo,
        path,
        ref,
      });
      if (!("content" in data) || typeof data.content !== "string") return;
      const buf = Buffer.from(data.content, "base64");
      out.push({
        path,
        content: truncate(buf.toString("utf8"), maxChars),
      });
    } catch (e) {
      log.warn("repo context file missing", { path, err: String(e) });
    }
  }

  for (const path of CONTEXT_FILES) {
    await tryGetContent(path, MAX_FILE_CHARS);
  }

  const testLike = new Set<string>();
  for (const f of changedFiles) {
    if (
      /\.(test|spec)\.(tsx?|jsx?|mts|cts)$/i.test(f.filename) ||
      /__tests__\//.test(f.filename)
    ) {
      testLike.add(f.filename);
    }
  }

  for (const f of changedFiles) {
    if (testLike.size >= 6) break;
    const lower = f.filename.toLowerCase();
    if (lower.includes("test") || lower.includes("spec")) {
      testLike.add(f.filename);
      continue;
    }
    const stem = f.filename.replace(/\.[^.]+$/, "");
    const candidates = [
      `${stem}.test.ts`,
      `${stem}.test.tsx`,
      `${stem}.spec.ts`,
      `${stem}.spec.tsx`,
    ];
    for (const c of candidates) {
      if (testLike.size >= 6) break;
      try {
        const { data } = await octokit.repos.getContent({
          owner,
          repo,
          path: c,
          ref,
        });
        if ("content" in data && typeof data.content === "string") {
          const buf = Buffer.from(data.content, "base64");
          testLike.add(c);
          out.push({
            path: c,
            content: truncate(buf.toString("utf8"), MAX_TEST_SNIPPET),
          });
        }
      } catch {
        // no neighbor test file
      }
    }
  }

  return out;
}
