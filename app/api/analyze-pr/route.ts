import { NextResponse } from "next/server";
import { ScanStatus } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { schedulePullRequestScan } from "@/lib/jobs/schedule-pr-scan";
import { log } from "@/lib/logger";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const cronSecret = process.env.CRON_OR_ADMIN_SECRET;
  const header = request.headers.get("authorization");
  const token = header?.startsWith("Bearer ") ? header.slice(7) : null;

  if (!cronSecret || token !== cronSecret) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  let body: { fullName?: string; prNumber?: number; headSha?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "invalid json" }, { status: 400 });
  }

  if (!body.fullName || typeof body.prNumber !== "number") {
    return NextResponse.json(
      { error: "fullName and prNumber are required" },
      { status: 400 },
    );
  }

  const repo = await prisma.repository.findFirst({
    where: { fullName: body.fullName },
  });

  if (!repo) {
    return NextResponse.json({ error: "repository not connected" }, { status: 404 });
  }

  if (!body.headSha) {
    return NextResponse.json({ error: "headSha required for targeted rerun" }, { status: 400 });
  }

  const scan = await prisma.pullRequestScan.upsert({
    where: {
      repositoryId_prNumber_headSha: {
        repositoryId: repo.id,
        prNumber: body.prNumber,
        headSha: body.headSha,
      },
    },
    create: {
      repositoryId: repo.id,
      prNumber: body.prNumber,
      headSha: body.headSha,
      status: ScanStatus.PENDING,
    },
    update: {
      status: ScanStatus.PENDING,
      errorMessage: null,
      githubReviewId: null,
    },
  });

  log.info("analyze.manual_queued", { scanId: scan.id });
  schedulePullRequestScan(scan.id);

  return NextResponse.json({ scanId: scan.id, status: "queued" });
}
