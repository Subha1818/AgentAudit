import Link from "next/link";
import { redirect } from "next/navigation";
import { desc, eq } from "drizzle-orm";
import { PlayCircle, ChevronRight } from "lucide-react";
import { auth } from "@/auth";
import { db } from "@/db";
import { runs } from "@/db/schema";
import { ensureUserProject } from "@/lib/projects";

export const dynamic = "force-dynamic";

function formatDuration(startedAt: Date, endedAt: Date | null): string {
  if (!endedAt) return "—";
  const ms = Math.max(0, endedAt.getTime() - startedAt.getTime());
  if (ms < 1000) return `${ms}ms`;
  const seconds = ms / 1000;
  if (seconds < 60) return `${seconds.toFixed(1)}s`;
  const mins = Math.floor(seconds / 60);
  const remSec = Math.round(seconds % 60);
  return `${mins}m ${remSec}s`;
}

function formatCost(costUsd: string): string {
  const value = Number(costUsd);
  if (!Number.isFinite(value) || value === 0) return "$0.0000";
  if (value < 0.0001) return `<$0.0001`;
  return `$${value.toFixed(4)}`;
}

const STATUS_STYLES: Record<string, string> = {
  running: "border-sky-800/70 bg-sky-950/60 text-sky-300",
  success: "border-emerald-800/70 bg-emerald-950/60 text-emerald-300",
  failed: "border-red-800/70 bg-red-950/60 text-red-300",
  blocked: "border-amber-800/70 bg-amber-950/60 text-amber-300",
  killed: "border-red-900/80 bg-red-950/80 text-red-400",
};

export default async function RunsPage() {
  const session = await auth();
  if (!session?.user?.id) {
    redirect("/");
  }

  const project = await ensureUserProject(session.user.id);

  const latestRuns = await db
    .select()
    .from(runs)
    .where(eq(runs.projectId, project.id))
    .orderBy(desc(runs.startedAt))
    .limit(50);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-foreground">
            <PlayCircle className="h-5 w-5 text-neutral-400" />
            Runs
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Latest 50 agent execution runs for{" "}
            <span className="font-medium text-neutral-300">{project.name}</span>
            .
          </p>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-border bg-card">
        {latestRuns.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-neutral-800 bg-neutral-900 text-neutral-400">
              <PlayCircle className="h-5 w-5" />
            </div>
            <h2 className="mt-4 text-sm font-semibold text-foreground">
              No agent runs recorded yet
            </h2>
            <p className="mt-1 max-w-md text-xs text-muted-foreground">
              Send events to{" "}
              <code className="rounded bg-neutral-900 px-1.5 py-0.5 font-mono text-neutral-300">
                POST /api/v1/ingest
              </code>{" "}
              using an API key from Settings, or run{" "}
              <code className="rounded bg-neutral-900 px-1.5 py-0.5 font-mono text-neutral-300">
                npm run test:ingest
              </code>
              .
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-border bg-neutral-900/40 text-xs font-medium text-muted-foreground">
                  <th className="px-4 py-3">Agent</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Started</th>
                  <th className="px-4 py-3 text-right">Duration</th>
                  <th className="px-4 py-3 text-right">Tokens</th>
                  <th className="px-4 py-3 text-right">Cost</th>
                  <th className="w-8 px-4 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {latestRuns.map((run) => {
                  const statusClass =
                    STATUS_STYLES[run.status] ??
                    "border-neutral-800 bg-neutral-900 text-neutral-300";
                  const mode = (run.metadata as { mode?: unknown } | null)
                    ?.mode;

                  return (
                    <tr
                      key={run.id}
                      className="group transition-colors hover:bg-neutral-900/40"
                    >
                      <td className="px-4 py-3">
                        <Link
                          href={`/dashboard/runs/${run.id}`}
                          className="block"
                        >
                          <div className="flex items-center gap-2">
                            <span className="font-medium text-foreground group-hover:underline">
                              {run.agentName}
                            </span>
                            {mode === "scripted" && (
                              <span className="inline-flex items-center rounded border border-amber-800/70 bg-amber-950/60 px-1.5 py-0.5 text-[10px] font-medium text-amber-300">
                                scripted
                              </span>
                            )}
                            {mode === "live" && (
                              <span className="inline-flex items-center rounded border border-emerald-800/70 bg-emerald-950/60 px-1.5 py-0.5 text-[10px] font-medium text-emerald-300">
                                live
                              </span>
                            )}
                          </div>
                          <div className="font-mono text-xs text-muted-foreground">
                            {run.id}
                          </div>
                        </Link>
                      </td>
                      <td className="px-4 py-3">
                        <Link
                          href={`/dashboard/runs/${run.id}`}
                          className="block"
                        >
                          <span
                            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize ${statusClass}`}
                          >
                            {run.status}
                          </span>
                        </Link>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs text-muted-foreground">
                        <Link
                          href={`/dashboard/runs/${run.id}`}
                          className="block"
                        >
                          {new Date(run.startedAt).toLocaleString()}
                        </Link>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-xs tabular-nums text-neutral-300">
                        <Link
                          href={`/dashboard/runs/${run.id}`}
                          className="block"
                        >
                          {formatDuration(run.startedAt, run.endedAt)}
                        </Link>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-xs tabular-nums text-neutral-300">
                        <Link
                          href={`/dashboard/runs/${run.id}`}
                          className="block"
                        >
                          {run.totalTokens.toLocaleString()}
                        </Link>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-xs tabular-nums text-neutral-300">
                        <Link
                          href={`/dashboard/runs/${run.id}`}
                          className="block"
                        >
                          {formatCost(run.totalCostUsd)}
                        </Link>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Link
                          href={`/dashboard/runs/${run.id}`}
                          aria-label={`Inspect run ${run.id}`}
                          className="inline-flex text-muted-foreground group-hover:text-foreground"
                        >
                          <ChevronRight className="h-4 w-4" />
                        </Link>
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
