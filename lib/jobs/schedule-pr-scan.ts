import { after } from "next/server";
import { processPullRequestScan } from "@/lib/jobs/process-pr-scan";
import { log } from "@/lib/logger";

export function schedulePullRequestScan(scanId: string) {
  after(() => {
    void processPullRequestScan(scanId).catch((err) => {
      log.error("scan.schedule_failed", {
        scanId,
        err: err instanceof Error ? err.message : String(err),
      });
    });
  });
}
