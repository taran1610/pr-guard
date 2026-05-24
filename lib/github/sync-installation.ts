import { prisma } from "@/lib/db/prisma";
import { log } from "@/lib/logger";

type InstallationPayload = {
  id: number;
  account?: { login?: string; type?: string } | null;
};

type RepositoryPayload = {
  id: number;
  name: string;
  full_name: string;
  owner: { login: string };
};

export async function upsertInstallation(payload: InstallationPayload) {
  const login = payload.account?.login ?? "unknown";
  const type = payload.account?.type ?? "User";
  return prisma.installation.upsert({
    where: { githubInstallationId: payload.id },
    create: {
      githubInstallationId: payload.id,
      accountLogin: login,
      accountType: type,
    },
    update: {
      accountLogin: login,
      accountType: type,
    },
  });
}

export async function upsertRepository(params: {
  installationGithubId: number;
  repo: RepositoryPayload;
}) {
  const installation = await prisma.installation.findUnique({
    where: { githubInstallationId: params.installationGithubId },
  });
  if (!installation) {
    log.warn("installation not found when upserting repo", {
      installationGithubId: params.installationGithubId,
    });
    return null;
  }

  return prisma.repository.upsert({
    where: { githubRepoId: params.repo.id },
    create: {
      githubRepoId: params.repo.id,
      fullName: params.repo.full_name,
      name: params.repo.name,
      ownerLogin: params.repo.owner.login,
      installationId: installation.id,
    },
    update: {
      fullName: params.repo.full_name,
      name: params.repo.name,
      ownerLogin: params.repo.owner.login,
      installationId: installation.id,
    },
  });
}

export async function removeRepository(githubRepoId: number) {
  await prisma.repository.deleteMany({ where: { githubRepoId } });
}
