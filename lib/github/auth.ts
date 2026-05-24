import { createAppAuth } from "@octokit/auth-app";
import { Octokit } from "@octokit/rest";

function normalizePrivateKey(raw: string | undefined): string {
  if (!raw) {
    throw new Error("GITHUB_APP_PRIVATE_KEY is not set");
  }
  if (raw.includes("BEGIN RSA PRIVATE KEY") || raw.includes("BEGIN PRIVATE KEY")) {
    return raw.replace(/\\n/g, "\n");
  }
  return Buffer.from(raw, "base64").toString("utf8");
}

export function getGitHubAppId(): number {
  const id = process.env.GITHUB_APP_ID;
  if (!id) throw new Error("GITHUB_APP_ID is not set");
  const n = Number(id);
  if (!Number.isFinite(n)) throw new Error("GITHUB_APP_ID must be a number");
  return n;
}

/** Octokit `createAppAuth` options for this GitHub App installation. */
export function createGitHubAppAuth(): Parameters<typeof createAppAuth>[0] {
  return {
    appId: getGitHubAppId(),
    privateKey: normalizePrivateKey(process.env.GITHUB_APP_PRIVATE_KEY),
  };
}

export function getInstallationOctokit(installationId: number): Octokit {
  const auth = createGitHubAppAuth();
  return new Octokit({
    authStrategy: createAppAuth,
    auth: {
      ...auth,
      installationId,
    },
  });
}
