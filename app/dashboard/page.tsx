import Link from "next/link";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db/prisma";
import { isDashboardAuthenticated } from "@/lib/auth/dashboard-cookie";
import { ReviewStatusBadge } from "@/components/ReviewStatusBadge";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  if (!(await isDashboardAuthenticated())) {
    redirect("/login?next=/dashboard");
  }

  const [repos, scans] = await Promise.all([
    prisma.repository.findMany({
      orderBy: { fullName: "asc" },
      include: { installation: true },
    }),
    prisma.pullRequestScan.findMany({
      orderBy: { updatedAt: "desc" },
      take: 40,
      include: { repository: true },
    }),
  ]);

  return (
    <main className="min-h-screen bg-slate-50">
      <div className="mx-auto max-w-6xl px-6 py-10">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">PR Guard</h1>
            <p className="mt-1 text-sm text-slate-600">
              Connected repositories and recent pull request scans.
            </p>
          </div>
          <Link href="/" className="text-sm font-medium text-blue-700 hover:underline">
            ← Landing
          </Link>
        </header>

        <section className="mt-10 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-lg font-semibold text-slate-900">Repositories</h2>
          {repos.length === 0 ? (
            <p className="mt-3 text-sm text-slate-600">
              Install the GitHub App on a repository, then open a pull request to populate this list.
            </p>
          ) : (
            <ul className="mt-4 divide-y divide-slate-100">
              {repos.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <div>
                    <Link
                      href={`/dashboard/repos/${r.id}`}
                      className="font-medium text-blue-800 hover:underline"
                    >
                      {r.fullName}
                    </Link>
                    <p className="text-xs text-slate-500">
                      installation {r.installation.githubInstallationId} · {r.installation.accountLogin}
                    </p>
                  </div>
                  <span className="rounded-full bg-slate-100 px-2 py-1 text-xs text-slate-700">
                    repo id {r.githubRepoId}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-lg font-semibold text-slate-900">Recent scans</h2>
          {scans.length === 0 ? (
            <p className="mt-3 text-sm text-slate-600">
              No scans yet. When a PR webhook is received, status and risk score appear here.
            </p>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="min-w-full text-left text-sm">
                <thead>
                  <tr className="text-xs uppercase tracking-wide text-slate-500">
                    <th className="pb-2 pr-4">Repository</th>
                    <th className="pb-2 pr-4">PR</th>
                    <th className="pb-2 pr-4">SHA</th>
                    <th className="pb-2 pr-4">Status</th>
                    <th className="pb-2 pr-4">Risk</th>
                    <th className="pb-2 pr-4">Failure</th>
                    <th className="pb-2">Updated</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {scans.map((row) => (
                    <tr key={row.id} className="align-top">
                      <td className="py-3 pr-4 font-medium text-slate-900">
                        <Link className="hover:underline" href={`/dashboard/repos/${row.repository.id}`}>
                          {row.repository.fullName}
                        </Link>
                      </td>
                      <td className="py-3 pr-4">
                        <a
                          className="text-blue-700 hover:underline"
                          href={`https://github.com/${row.repository.fullName}/pull/${row.prNumber}`}
                          target="_blank"
                          rel="noreferrer"
                        >
                          #{row.prNumber}
                        </a>
                      </td>
                      <td className="py-3 pr-4 font-mono text-xs text-slate-600">
                        {row.headSha.slice(0, 7)}
                      </td>
                      <td className="py-3 pr-4">
                        <ReviewStatusBadge status={row.status} />
                      </td>
                      <td className="py-3 pr-4 text-slate-800">{row.riskScore ?? "—"}</td>
                      <td className="py-3 pr-4 max-w-xs truncate text-xs text-red-700" title={row.errorMessage ?? ""}>
                        {row.errorMessage ? row.errorMessage : "—"}
                      </td>
                      <td className="py-3 text-xs text-slate-500">{row.updatedAt.toISOString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
