# PR Guard

PR Guard is a GitHub App that reviews pull requests with an LLM and posts a **summary review** plus up to **three** high-confidence **inline comments**. It focuses on real bugs, missing tests, security issues, and logic problems—not formatting noise.

## What it does

1. Receives GitHub webhooks for pull requests (`opened`, `synchronize`, `reopened`).
2. Verifies `x-hub-signature-256` against the **raw** request body.
3. Fetches PR metadata, changed files, unified diff (truncated when huge), and lightweight repo context (`README`, `package.json`, common configs, nearby tests).
4. Calls an OpenAI-compatible chat model with a **strict JSON-only** prompt.
5. Validates model output with Zod; on failure, records a structured error in Postgres.
6. Posts a single PR review via the GitHub REST API (`pulls.createReview`).
7. Persists **scans** (`PullRequestScan`) and optional **posted line comments** (`ReviewComment`).

### Retry-safe behavior

- **`X-GitHub-Delivery`** is stored on the scan when present; duplicate deliveries short-circuit.
- **Same `(repository, PR#, head SHA)`** does not re-run if a scan is already **COMPLETED**.
- **In-flight** scans (`PROCESSING`) ignore duplicate webhooks for the same SHA.
- **Identical diff fingerprint** (hash of full diff text) as a prior completed scan for the same PR but a different SHA skips LLM/GitHub noise (edge case).

## Install the GitHub App

1. GitHub → **Settings → Developer settings → GitHub Apps → New GitHub App**.
2. **Webhook URL:** `https://<your-host>/api/webhooks/github`
3. **Webhook secret:** set `GITHUB_WEBHOOK_SECRET` to the same value.
4. **Permissions:** Repository metadata (read), Contents (read), Pull requests (read & write).
5. **Subscribe to events:** `Installation`, `Installation repositories`, `Pull request`.
6. Create a **private key** → `GITHUB_APP_PRIVATE_KEY` (PEM with `\n` escapes or base64 PEM).
7. **App ID** → `GITHUB_APP_ID`. Install the app on your repository.

## Required environment variables

| Variable | Purpose |
|----------|---------|
| `DATABASE_URL` | Postgres connection string |
| `GITHUB_APP_ID` | GitHub App numeric id |
| `GITHUB_APP_PRIVATE_KEY` | PEM for app auth |
| `GITHUB_WEBHOOK_SECRET` | Webhook HMAC secret |
| `LLM_API_KEY` or `OPENAI_API_KEY` | Model provider API key |
| `OPENAI_BASE_URL` / `LLM_BASE_URL` | Optional compatible API base URL |
| `OPENAI_MODEL` / `LLM_MODEL` | Model name (default `gpt-4o-mini`) |
| `DASHBOARD_PASSWORD` | Dashboard login password |
| `DASHBOARD_SESSION_SECRET` | HMAC secret for dashboard cookie |
| `CRON_OR_ADMIN_SECRET` | Bearer token for `POST /api/analyze-pr` |
| `INTERNAL_JOB_SECRET` | Optional header secret for `POST /api/internal/process-review` |
| `APP_URL` | Public site URL (helpful for docs / absolute links) |

Copy [`.env.example`](./.env.example) to `.env` and fill values.

## Sample model prompt (shape)

The system prompt requires JSON only:

```json
{
  "riskScore": 7,
  "summary": "…",
  "issues": [
    {
      "severity": "high",
      "file": "src/auth.ts",
      "line": 42,
      "title": "Missing null check",
      "explanation": "…",
      "suggestedFix": "…"
    }
  ],
  "missingTests": ["…"],
  "securityConcerns": ["…"],
  "maintainabilityNotes": ["…"]
}
```

Large diffs are **chunked**; chunk results are merged conservatively (risk score = max, issues deduped).

## Local development

```bash
cp .env.example .env
npm install
npx prisma migrate dev --name init
# or: npx prisma db push
npm run dev
```

If you previously used the older `PullRequestReview` schema, reset or migrate your database—the current models are `PullRequestScan` and `ReviewComment`.

Open [http://localhost:3000](http://localhost:3000). Dashboard: `/login` then `/dashboard`.

### Scripts

| Script | Description |
|--------|-------------|
| `npm run dev` | Next.js dev server |
| `npm run build` | `prisma generate` + production build |
| `npm run lint` | ESLint |
| `npm run prisma:generate` | Generate Prisma client |
| `npm run prisma:migrate` | Create/apply dev migrations |

## Deployment (Vercel / Railway)

1. Provision **Postgres** and set `DATABASE_URL`.
2. Run migrations in CI or release phase: `npx prisma migrate deploy` (or `db push` for prototypes).
3. Configure all env vars on the host.
4. Point the GitHub App webhook to `/api/webhooks/github`.
5. `vercel.json` sets extended `maxDuration` on API routes for LLM work scheduled via `after()`.

For heavy throughput, replace `after()` with a real queue—see `lib/queue/placeholder.ts`.

## Project layout

- `app/api/webhooks/github/route.ts` — Webhook entry + scheduling
- `lib/github/auth.ts` — `createGitHubAppAuth`, `getInstallationOctokit`
- `lib/github/webhooks.ts` — `verifyWebhookSignature`
- `lib/github/fetch-*.ts` — PR metadata, files, diff, repo context
- `lib/github/build-pr-analysis-context.ts` — Assembles structured context
- `lib/github/reviews.ts` — GitHub review posting
- `lib/analysis/review.ts` — LLM call + JSON validation + fallbacks
- `lib/jobs/process-pr-scan.ts` — End-to-end scan pipeline
- `prisma/schema.prisma` — `Installation`, `Repository`, `PullRequestScan`, `ReviewComment`

## License

MIT
