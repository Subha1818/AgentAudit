import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { and, asc, eq } from "drizzle-orm";
import { ArrowLeft, Clock, Coins, Cpu } from "lucide-react";
import { auth } from "@/auth";
import { db } from "@/db";
import { events, runs } from "@/db/schema";
import { ensureUserProject } from "@/lib/projects";

export const dynamic = "force-dynamic";

function formatCost(costUsd: string | null): string {
  if (!costUsd) return "$0.0000";
  const value = Number(costUsd);
  if (!Number.isFinite(value) || value === 0) return "$0.0000";
  if (value < 0.0001) return "<$0.0001";
  return `$${value.toFixed(6)}`;
}

function formatDurationMs(ms: number | null): string {
  if (ms === null || ms === undefined) return "—";
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(2)}s`;
}

const EVENT_TYPE_STYLES: Record<string, string> = {
  run_start: "border-neutral-700 bg-neutral-900 text-neutral-300",
  run_end: "border-emerald-800/70 bg-emerald-950/50 text-emerald-300",
  llm_call: "border-sky-800/70 bg-sky-950/50 text-sky-300",
  tool_call: "border-amber-800/70 bg-amber-950/50 text-amber-300",
  error: "border-red-800/70 bg-red-950/50 text-red-300",
  approval_request: "border-neutral-700 bg-neutral-900 text-neutral-200",
};

const RUN_STATUS_STYLES: Record<string, string> = {
  running: "border-sky-800/70 bg-sky-950/60 text-sky-300",
  success: "border-emerald-800/70 bg-emerald-950/60 text-emerald-300",
  failed: "border-red-800/70 bg-red-950/60 text-red-300",
  blocked: "border-amber-800/70 bg-amber-950/60 text-amber-300",
  killed: "border-red-900/80 bg-red-950/80 text-red-400",
};

export default async function RunDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await auth();
  if (!session?.user?.id) {
    redirect("/");
  }

  const { id } = await params;
  const project = await ensureUserProject(session.user.id);

  const uuidRegex =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!uuidRegex.test(id)) {
    notFound();
  }

  const [run] = await db
    .select()
    .from(runs)
    .where(and(eq(runs.id, id), eq(runs.projectId, project.id)))
    .limit(1);

  if (!run) {
    notFound();
  }

  const runEvents = await db
    .select()
    .from(events)
    .where(eq(events.runId, run.id))
    .orderBy(asc(events.createdAt));

  const runStatusStyle =
    RUN_STATUS_STYLES[run.status] ??
    "border-neutral-800 bg-neutral-900 text-neutral-300";
  const mode = (run.metadata as { mode?: unknown } | null)?.mode;

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/dashboard/runs"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Runs
        </Link>

        <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-2xl font-bold tracking-tight text-foreground">
                {run.agentName}
              </h1>
              <span
                className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize ${runStatusStyle}`}
              >
                {run.status}
              </span>
              {mode === "scripted" && (
                <span className="inline-flex items-center rounded-full border border-amber-800/70 bg-amber-950/60 px-2.5 py-0.5 text-xs font-medium text-amber-300">
                  scripted
                </span>
              )}
              {mode === "live" && (
                <span className="inline-flex items-center rounded-full border border-emerald-800/70 bg-emerald-950/60 px-2.5 py-0.5 text-xs font-medium text-emerald-300">
                  live
                </span>
              )}
            </div>
            <p className="mt-1 font-mono text-xs text-muted-foreground">
              {run.id}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs text-neutral-300">
            <div className="flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-1.5">
              <Clock className="h-3.5 w-3.5 text-muted-foreground" />
              <span>{new Date(run.startedAt).toLocaleString()}</span>
            </div>
            <div className="flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-1.5 font-mono tabular-nums">
              <Cpu className="h-3.5 w-3.5 text-muted-foreground" />
              <span>{run.totalTokens.toLocaleString()} tokens</span>
            </div>
            <div className="flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-1.5 font-mono tabular-nums">
              <Coins className="h-3.5 w-3.5 text-muted-foreground" />
              <span>{formatCost(run.totalCostUsd)}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Events List */}
      <div className="overflow-hidden rounded-xl border border-border bg-card">
        <div className="flex items-center justify-between border-b border-border bg-neutral-900/40 px-4 py-3">
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Execution Trace ({runEvents.length} events)
          </span>
        </div>

        {runEvents.length === 0 ? (
          <div className="p-8 text-center text-xs text-muted-foreground">
            No events recorded for this run yet.
          </div>
        ) : (
          <div className="divide-y divide-border">
            {runEvents.map((evt, index) => {
              const typeStyle =
                EVENT_TYPE_STYLES[evt.type] ??
                "border-neutral-800 bg-neutral-900 text-neutral-300";
              const totalEventTokens =
                (evt.tokensIn ?? 0) + (evt.tokensOut ?? 0);

              return (
                <div key={evt.id} className="space-y-3 p-4">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="w-6 font-mono text-xs text-muted-foreground">
                        #{index + 1}
                      </span>
                      <span
                        className={`inline-flex items-center rounded border px-2 py-0.5 font-mono text-[11px] font-medium ${typeStyle}`}
                      >
                        {evt.type}
                      </span>
                      <span className="text-sm font-medium text-foreground">
                        {evt.name}
                      </span>
                      {evt.model && (
                        <span className="rounded bg-neutral-900 px-2 py-0.5 font-mono text-[11px] text-neutral-400">
                          {evt.model}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-4 font-mono text-xs tabular-nums text-muted-foreground">
                      <span>{formatDurationMs(evt.durationMs)}</span>
                      <span>
                        {totalEventTokens > 0
                          ? `${evt.tokensIn ?? 0} in / ${evt.tokensOut ?? 0} out`
                          : "—"}
                      </span>
                      <span className="text-neutral-300">
                        {formatCost(evt.costUsd)}
                      </span>
                    </div>
                  </div>

                  {(evt.input !== null || evt.output !== null) && (
                    <div className="grid gap-3 pl-0 sm:pl-8 md:grid-cols-2">
                      {evt.input !== null && (
                        <div className="rounded-md border border-neutral-800 bg-neutral-950/70 p-3">
                          <div className="mb-1 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                            Input
                          </div>
                          <pre className="max-h-40 overflow-auto font-mono text-xs text-neutral-300">
                            {JSON.stringify(evt.input, null, 2)}
                          </pre>
                        </div>
                      )}
                      {evt.output !== null && (
                        <div className="rounded-md border border-neutral-800 bg-neutral-950/70 p-3">
                          <div className="mb-1 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                            Output
                          </div>
                          <pre className="max-h-40 overflow-auto font-mono text-xs text-neutral-300">
                            {JSON.stringify(evt.output, null, 2)}
                          </pre>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
