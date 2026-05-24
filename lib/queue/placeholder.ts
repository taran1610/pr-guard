/**
 * Placeholder for a future durable queue (BullMQ, Inngest, SQS, etc.).
 *
 * Today, PR Guard schedules work with Next.js `after()` from `lib/jobs/schedule-pr-scan.ts`.
 * Move long-running or high-volume processing here when webhooks outgrow serverless limits.
 */
export const QUEUE_TODO = "enqueue_pull_request_scan";
