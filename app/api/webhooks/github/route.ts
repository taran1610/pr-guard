import { NextResponse } from "next/server";
import { ScanStatus } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { verifyWebhookSignature } from "@/lib/github/webhooks";
import {
  removeRepository,
  upsertInstallation,
  upsertRepository,
} from "@/lib/github/sync-installation";
import { schedulePullRequestScan } from "@/lib/jobs/schedule-pr-scan";
import { log } from "@/lib/logger";

type RepositoryPayload = {
  id: number;
  name: string;
  full_name: string;
  owner: { login: string };
};

export const runtime = "nodejs";

const PR_ACTIONS = new Set(["opened", "synchronize", "reopened"]);

function safeString(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

function safeNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

export async function POST(request: Request) {
  const signature = request.headers.get("x-hub-signature-256");
  const event = request.headers.get("x-github-event") ?? "unknown";
  const deliveryId = request.headers.get("x-github-delivery");

  let rawBody: string;
  try {
    rawBody = await request.text();
  } catch (e) {
    log.error("webhook.read_body_failed", { err: String(e) });
    return NextResponse.json({ ok: false, error: "invalid body" }, { status: 400 });
  }

  try {
    if (!verifyWebhookSignature(rawBody, signature)) {
      log.warn("webhook.bad_signature", { event });
      return NextResponse.json({ error: "invalid signature" }, { status: 401 });
    }
  } catch (e) {
    log.error("webhook.verify_misconfigured", { err: String(e) });
    return NextResponse.json({ error: "server misconfigured" }, { status: 500 });
  }

  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(rawBody) as Record<string, unknown>;
  } catch (e) {
    log.error("webhook.invalid_json", { err: String(e) });
    return NextResponse.json({ ignored: true, reason: "invalid_json" }, { status: 200 });
  }

  log.info("webhook.received", { event, deliveryId });

  try {
    if (event === "installation") {
      const action = safeString(payload.action);
      const installation = payload.installation as
        | { id: number; account?: { login?: string; type?: string } }
        | undefined;
      const repos = payload.repositories as RepositoryPayload[] | undefined;

      if (installation && (action === "created" || action === "unsuspend")) {
        await upsertInstallation(installation);
        if (repos?.length) {
          for (const r of repos) {
            await upsertRepository({
              installationGithubId: installation.id,
              repo: r,
            });
          }
        }
      }
      if (installation && (action === "deleted" || action === "suspend")) {
        await prisma.installation.deleteMany({
          where: { githubInstallationId: installation.id },
        });
      }
      return NextResponse.json({ ok: true });
    }

    if (event === "installation_repositories") {
      const action = safeString(payload.action);
      const installation = payload.installation as { id: number } | undefined;
      const reposAdded = payload.repositories_added as RepositoryPayload[] | undefined;
      const reposRemoved = payload.repositories_removed as Array<{ id: number }> | undefined;

      if (installation) {
        await upsertInstallation(
          payload.installation as { id: number; account?: { login?: string; type?: string } },
        );
      }

      if (action === "added" && installation && reposAdded) {
        for (const repo of reposAdded) {
          await upsertRepository({
            installationGithubId: installation.id,
            repo,
          });
        }
      }

      if (action === "removed" && reposRemoved) {
        for (const repo of reposRemoved) {
          await removeRepository(repo.id);
        }
      }

      return NextResponse.json({ ok: true });
    }

    if (event === "pull_request") {
      const action = safeString(payload.action);
      if (!action || !PR_ACTIONS.has(action)) {
        return NextResponse.json({ ignored: true });
      }

      const pr = payload.pull_request as Record<string, unknown> | undefined;
      const repo = payload.repository as Record<string, unknown> | undefined;
      const installation = payload.installation as { id: number } | undefined;

      const prNumber = pr ? safeNumber(pr.number) : undefined;
      const head = pr?.head as Record<string, unknown> | undefined;
      const base = pr?.base as Record<string, unknown> | undefined;
      const headSha = head ? safeString(head.sha) : undefined;
      const baseSha = base ? safeString(base.sha) : undefined;
      const title = pr ? safeString(pr.title) : undefined;
      const user = pr?.user as Record<string, unknown> | undefined;
      const authorLogin = user ? safeString(user.login) : undefined;

      const repoId = repo ? safeNumber(repo.id) : undefined;
      const repoName = repo ? safeString(repo.name) : undefined;
      const fullName = repo ? safeString((repo as { full_name?: unknown }).full_name) : undefined;
      const ownerObj = repo?.owner as Record<string, unknown> | undefined;
      const ownerLogin = ownerObj ? safeString(ownerObj.login) : undefined;

      if (
        !prNumber ||
        !headSha ||
        !repoId ||
        !repoName ||
        !fullName ||
        !ownerLogin ||
        !installation
      ) {
        log.warn("webhook.pull_request.malformed", { deliveryId });
        return NextResponse.json({ ignored: true, reason: "malformed_pull_request" }, { status: 200 });
      }

      const repoPayload: RepositoryPayload = {
        id: repoId,
        name: repoName,
        full_name: fullName,
        owner: { login: ownerLogin },
      };

      await upsertInstallation(
        payload.installation as { id: number; account?: { login?: string; type?: string } },
      );

      const dbRepo = await upsertRepository({
        installationGithubId: installation.id,
        repo: repoPayload,
      });

      if (!dbRepo) {
        log.error("webhook.repo_not_linked", { fullName });
        return NextResponse.json({ error: "repo not linked" }, { status: 500 });
      }

      if (deliveryId) {
        const dup = await prisma.pullRequestScan.findUnique({
          where: { githubDeliveryId: deliveryId },
        });
        if (dup) {
          log.info("webhook.delivery_deduped", { deliveryId, scanId: dup.id });
          return NextResponse.json({ ok: true, duplicateDelivery: true });
        }
      }

      const existing = await prisma.pullRequestScan.findUnique({
        where: {
          repositoryId_prNumber_headSha: {
            repositoryId: dbRepo.id,
            prNumber,
            headSha,
          },
        },
      });

      if (existing?.status === ScanStatus.COMPLETED) {
        log.info("webhook.scan_deduped_sha", { fullName, pr: prNumber, headSha });
        return NextResponse.json({ deduped: true });
      }

      if (existing?.status === ScanStatus.PROCESSING) {
        log.info("webhook.scan_in_flight", { fullName, pr: prNumber, headSha });
        return NextResponse.json({ inFlight: true });
      }

      const scan = await prisma.pullRequestScan.upsert({
        where: {
          repositoryId_prNumber_headSha: {
            repositoryId: dbRepo.id,
            prNumber,
            headSha,
          },
        },
        create: {
          repositoryId: dbRepo.id,
          prNumber,
          headSha,
          baseSha: baseSha ?? null,
          title: title ?? null,
          authorLogin: authorLogin ?? null,
          status: ScanStatus.PENDING,
          githubDeliveryId: deliveryId ?? null,
        },
        update: {
          title: title ?? null,
          authorLogin: authorLogin ?? null,
          baseSha: baseSha ?? null,
          status: ScanStatus.PENDING,
          errorMessage: null,
          githubDeliveryId: deliveryId ?? existing?.githubDeliveryId,
        },
      });

      schedulePullRequestScan(scan.id);
      return NextResponse.json({ queued: true, scanId: scan.id });
    }

    return NextResponse.json({ ignored: true });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    log.error("webhook.handler_failed", { event, err: message });
    return NextResponse.json({ error: "handler failed" }, { status: 500 });
  }
}
