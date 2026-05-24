import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db/prisma";
import { isDashboardAuthenticated } from "@/lib/auth/dashboard-cookie";
import { ReviewStatusBadge } from "@/components/ReviewStatusBadge";

export const dynamic = "force-dynamic";

export default async function RepoDetailPage({
  params,
}: {
  params: Promise<{ repoId: string }>;
}) {
  if (!(await isDashboardAuthenticated())) {
    redirect("/login?next=/dashboard");
  }

  const { repoId } = await params;

  const repo = await prisma.repository.findUnique({
    where: { id: repoId },
    include: {
      installation: true,
      pullRequestScans: { orderBy: { updatedAt: "desc" }, take: 50 },
    },
  });

  if (!repo) {
    notFound();
  }

  return (
    <main className="min-h-screen bg-slate-50">
      <div className="mx-auto max-w-5xl px-6 py-10">
        <div className="text-sm text-slate-600">
          <Link href="/dashboard" className="text-blue-700 hover:underline">
            ← Dashboard
          </Link>
        </div>
        <h1 className="mt-4 text-2xl font-bold text-slate-900">{repo.fullName}</h1>
        <p className="mt-1 text-sm text-slate-600">
          Installation {repo.installation.githubInstallationId} · GitHub repo id {repo.githubRepoId}
        </p>

        <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-lg font-semibold text-slate-900">Pull request scans</h2>
          {repo.pullRequestScans.length === 0 ? (
            <p className="mt-3 text-sm text-slate-600">No scans for this repository yet.</p>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="min-w-full text-left text-sm">
                <thead>
                  <tr className="text-xs uppercase tracking-wide text-slate-500">
                    <th className="pb-2 pr-4">PR</th>
                    <th className="pb-2 pr-4">SHA</th>
                    <th className="pb-2 pr-4">Status</th>
                    <th className="pb-2 pr-4">Risk</th>
                    <th className="pb-2 pr-4">Review</th>
                    <th className="pb-2 pr-4">Failure</th>
                    <th className="pb-2">Last updated</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {repo.pullRequestScans.map((s) => (
                    <tr key={s.id}>
                      <td className="py-3 pr-4">
                        <a
                          className="text-blue-700 hover:underline"
                          href={`https://github.com/${repo.fullName}/pull/${s.prNumber}`}
                          target="_blank"
                          rel="noreferrer"
                        >
                          #{s.prNumber}
                        </a>
                      </td>
                      <td className="py-3 pr-4 font-mono text-xs text-slate-600">
                        {s.headSha.slice(0, 7)}
                      </td>
                      <td className="py-3 pr-4">
                        <ReviewStatusBadge status={s.status} />
                      </td>
                      <td className="py-3 pr-4">{s.riskScore ?? "—"}</td>
                      <td className="py-3 pr-4 font-mono text-xs">
                        {s.githubReviewId ?? "—"}
                      </td>
                      <td className="py-3 pr-4 max-w-xs truncate text-xs text-red-700" title={s.errorMessage ?? ""}>
                        {s.errorMessage ?? "—"}
                      </td>
                      <td className="py-3 text-xs text-slate-500">{s.updatedAt.toISOString()}</td>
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
