import Link from "next/link";

export default function HomePage() {
  return (
    <main className="min-h-screen bg-gradient-to-b from-slate-50 to-white">
      <div className="mx-auto max-w-5xl px-6 py-16">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div className="text-lg font-semibold tracking-tight text-slate-900">
            PR Guard
          </div>
          <Link
            href="/login"
            className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-800 shadow-sm hover:bg-slate-50"
          >
            Dashboard login
          </Link>
        </header>

        <section className="mt-16 space-y-6">
          <p className="text-sm font-semibold uppercase tracking-wide text-blue-700">
            AI code review for GitHub
          </p>
          <h1 className="text-4xl font-bold tracking-tight text-slate-900 sm:text-5xl">
            Catch risky pull requests before they ship.
          </h1>
          <p className="max-w-2xl text-lg text-slate-600">
            PR Guard reads the diff and lightweight repo context, asks a model for a structured
            risk review, and posts a concise summary on the pull request—plus a handful of
            high-signal line comments when confidence is high.
          </p>
        </section>

        <section className="mt-14 grid gap-6 sm:grid-cols-3">
          {[
            {
              title: "Webhook-native",
              body: "Install the GitHub App on a repo. Every opened or updated PR is scanned automatically.",
            },
            {
              title: "Senior-style signal",
              body: "Focus on logic, security, async pitfalls, missing tests, and regressions—not formatting noise.",
            },
            {
              title: "Operator-friendly",
              body: "Risk score, scan history, and errors are visible in the dashboard for demos and debugging.",
            },
          ].map((card) => (
            <div
              key={card.title}
              className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
            >
              <h2 className="text-base font-semibold text-slate-900">{card.title}</h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">{card.body}</p>
            </div>
          ))}
        </section>

        <section className="mt-16 rounded-2xl border border-slate-200 bg-slate-900 p-8 text-slate-50">
          <h2 className="text-xl font-semibold">Positioning</h2>
          <p className="mt-3 max-w-3xl text-slate-200">
            “PR Guard reviews your pull requests like a senior engineer and catches risky logic
            before merge.” Ship the open-source core first; layer premium rules, repo memory, and
            team tone later.
          </p>
        </section>

        <footer className="mt-16 text-sm text-slate-500">
          Built for Vercel or Railway · Next.js App Router · Prisma · Octokit · OpenAI-compatible APIs
        </footer>
      </div>
    </main>
  );
}
