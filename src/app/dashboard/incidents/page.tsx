import Link from "next/link";
import { redirect } from "next/navigation";
import { and, desc, eq } from "drizzle-orm";
import { AlertTriangle, CheckCircle2, RotateCcw } from "lucide-react";
import { db } from "@/db";
import { incidents, runs } from "@/db/schema";
import { getSession, getProject } from "@/lib/session";
import { AutoRefresh } from "@/components/auto-refresh";
import { reopenIncident, resolveIncident } from "./actions";

export const dynamic = "force-dynamic";

const SEVERITY_BADGE: Record<string, string> = {
  low: "border-neutral-700 bg-neutral-900 text-neutral-300",
  medium: "border-amber-800/70 bg-amber-950/60 text-amber-300",
  high: "border-orange-800/70 bg-orange-950/60 text-orange-300",
  critical: "border-red-800/70 bg-red-950/60 text-red-300",
};

export default async function IncidentsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const session = await getSession();
  if (!session?.user?.id) {
    redirect("/");
  }

  const project = await getProject(session.user.id);
  const { status: rawFilter } = await searchParams;
  const filter =
    rawFilter === "resolved" || rawFilter === "all" ? rawFilter : "open";

  const whereClause =
    filter === "all"
      ? eq(incidents.projectId, project.id)
      : and(
          eq(incidents.projectId, project.id),
          eq(incidents.status, filter)
        );

  const rows = await db
    .select({
      id: incidents.id,
      runId: incidents.runId,
      type: incidents.type,
      severity: incidents.severity,
      title: incidents.title,
      status: incidents.status,
      aiGeneratedAt: incidents.aiGeneratedAt,
      createdAt: incidents.createdAt,
      agentName: runs.agentName,
    })
    .from(incidents)
    .leftJoin(runs, eq(incidents.runId, runs.id))
    .where(whereClause)
    .orderBy(desc(incidents.createdAt))
    .limit(100);

  const tabs = [
    { key: "open", label: "Open" },
    { key: "resolved", label: "Resolved" },
    { key: "all", label: "All" },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-foreground">
            <AlertTriangle className="h-5 w-5 text-neutral-400" />
            Incidents
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Detected policy violations, loops, sensitive data accesses, and
            exfiltration chains.
          </p>
        </div>
        <AutoRefresh intervalMs={15000} />
      </div>

      {/* Filter Tabs */}
      <div className="inline-flex items-center gap-1 rounded-lg border border-border bg-neutral-900/50 p-1">
        {tabs.map((tab) => {
          const active = filter === tab.key;
          return (
            <Link
              key={tab.key}
              href={`/dashboard/incidents?status=${tab.key}`}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                active
                  ? "bg-accent text-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {tab.label}
            </Link>
          );
        })}
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-xl border border-border bg-card">
        {rows.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-neutral-800 bg-neutral-900 text-neutral-400">
              <CheckCircle2 className="h-5 w-5" />
            </div>
            <h2 className="mt-4 text-sm font-semibold text-foreground">
              No {filter === "all" ? "" : filter} incidents
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">
              All monitored agent activity looks clean for this filter.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-border bg-neutral-900/40 text-xs font-medium text-muted-foreground">
                  <th className="px-4 py-3">Severity</th>
                  <th className="px-4 py-3">Title</th>
                  <th className="px-4 py-3">Agent</th>
                  <th className="px-4 py-3">Run</th>
                  <th className="px-4 py-3">Time</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rows.map((inc) => {
                  const sevBadge =
                    SEVERITY_BADGE[inc.severity] ?? SEVERITY_BADGE.low;

                  return (
                    <tr
                      key={inc.id}
                      className="transition-colors hover:bg-neutral-900/40"
                    >
                      <td className="whitespace-nowrap px-4 py-3">
                        <span
                          className={`inline-flex items-center rounded border px-2 py-0.5 text-[11px] font-medium uppercase ${sevBadge}`}
                        >
                          {inc.severity}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <Link
                            href={`/dashboard/incidents/${inc.id}`}
                            className="font-medium text-foreground hover:underline"
                          >
                            {inc.title}
                          </Link>
                          {inc.aiGeneratedAt && (
                            <span className="inline-flex items-center rounded border border-sky-800/70 bg-sky-950/60 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-sky-300">
                              AI
                            </span>
                          )}
                        </div>
                        <div className="font-mono text-[11px] text-muted-foreground">
                          {inc.type}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs text-neutral-300">
                        {inc.agentName ?? "Unknown"}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-xs">
                        <Link
                          href={`/dashboard/runs/${inc.runId}`}
                          className="text-muted-foreground hover:text-foreground hover:underline"
                        >
                          {inc.runId.slice(0, 8)}...
                        </Link>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs text-muted-foreground">
                        {new Date(inc.createdAt).toLocaleString()}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <span
                          className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium capitalize ${
                            inc.status === "resolved"
                              ? "border-neutral-800 bg-neutral-900 text-neutral-400"
                              : "border-amber-800/60 bg-amber-950/40 text-amber-300"
                          }`}
                        >
                          {inc.status}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right">
                        {inc.status === "open" ? (
                          <form action={resolveIncident.bind(null, inc.id)}>
                            <button
                              type="submit"
                              className="inline-flex items-center gap-1 rounded-md border border-neutral-700 bg-neutral-900 px-2.5 py-1 text-xs font-medium text-neutral-200 transition-colors hover:bg-neutral-800"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                              Resolve
                            </button>
                          </form>
                        ) : (
                          <form action={reopenIncident.bind(null, inc.id)}>
                            <button
                              type="submit"
                              className="inline-flex items-center gap-1 rounded-md border border-neutral-800 bg-transparent px-2.5 py-1 text-xs font-medium text-neutral-400 transition-colors hover:bg-neutral-900 hover:text-neutral-200"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                              Reopen
                            </button>
                          </form>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
