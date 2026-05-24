import { NextResponse } from "next/server";
import { processPullRequestScan } from "@/lib/jobs/process-pr-scan";
import { log } from "@/lib/logger";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const secret = process.env.INTERNAL_JOB_SECRET;
  if (!secret) {
    return NextResponse.json({ error: "not configured" }, { status: 501 });
  }

  const header = request.headers.get("x-pr-guard-secret");
  if (header !== secret) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  let body: { scanId?: string; reviewId?: string };
  try {
    body = (await request.json()) as { scanId?: string; reviewId?: string };
  } catch {
    return NextResponse.json({ error: "invalid json" }, { status: 400 });
  }

  const scanId = body.scanId ?? body.reviewId;
  if (!scanId) {
    return NextResponse.json({ error: "scanId required" }, { status: 400 });
  }

  log.info("internal.process_review", { scanId });

  void processPullRequestScan(scanId).catch((err) => {
    log.error("internal.process_review_failed", {
      scanId,
      err: err instanceof Error ? err.message : String(err),
    });
  });

  return NextResponse.json({ accepted: true }, { status: 202 });
}
