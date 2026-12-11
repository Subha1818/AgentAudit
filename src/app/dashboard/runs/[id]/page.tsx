import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { and, asc, desc, eq } from "drizzle-orm";
import { AlertTriangle, ArrowLeft, Clock, Coins, Cpu } from "lucide-react";
import { db } from "@/db";
import { events, incidents, runs } from "@/db/schema";
import { getSession, getProject } from "@/lib/session";
import { AutoRefresh } from "@/components/auto-refresh";
import { KillRunButton } from "@/components/kill-run-button";
import { ReplayViewer } from "@/components/replay-viewer";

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

function getRiskBorderAndChip(score: number): {
  borderClass: string;
  chipClass: string;
} | null {
  if (score <= 0) return null;
  if (score >= 90) {
    return {
      borderClass: "border-l-4 border-l-red-500 bg-red-950/10",
      chipClass: "border-red-800/70 bg-red-950/60 text-red-300",
    };
  }
  if (score >= 70) {
    return {
      borderClass: "border-l-4 border-l-orange-500 bg-orange-950/10",
      chipClass: "border-orange-800/70 bg-orange-950/60 text-orange-300",
    };
  }
  return {
    borderClass: "border-l-4 border-l-amber-500 bg-amber-950/10",
    chipClass: "border-amber-800/70 bg-amber-950/60 text-amber-300",
  };
}

const SEVERITY_BADGE: Record<string, string> = {
  low: "border-neutral-700 bg-neutral-900 text-neutral-300",
  medium: "border-amber-800/70 bg-amber-950/60 text-amber-300",
  high: "border-orange-800/70 bg-orange-950/60 text-orange-300",
  critical: "border-red-800/70 bg-red-950/60 text-red-300",
};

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
  blocked: "border-orange-800/70 bg-orange-950/60 text-orange-300",
  killed: "border-red-900/80 bg-red-950/80 text-red-400",
};

export default async function RunDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ view?: string }>;
}) {
  const session = await getSession();
  if (!session?.user?.id) {
    redirect("/");
  }

  const [{ id }, { view: rawView }] = await Promise.all([params, searchParams]);
  const activeView = rawView === "replay" ? "replay" : "trace";
  const project = await getProject(session.user.id);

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

  const [runEvents, runIncidents] = await Promise.all([
    db
      .select()
      .from(events)
      .where(eq(events.runId, run.id))
      .orderBy(asc(events.createdAt), asc(events.id)),
    db
      .select()
      .from(incidents)
      .where(eq(incidents.runId, run.id))
      .orderBy(desc(incidents.createdAt)),
  ]);

  const runStatusStyle =
    RUN_STATUS_STYLES[run.status] ??
    "border-neutral-800 bg-neutral-900 text-neutral-300";
  const mode = (run.metadata as { mode?: unknown } | null)?.mode;

  return (
    <div className="space-y-6">
      <div>
        <div className="flex items-center justify-between">
          <Link
            href="/dashboard/runs"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Runs
          </Link>
          <AutoRefresh intervalMs={15000} />
        </div>

        <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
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
              {run.riskScore > 0 && (
                <span className="inline-flex items-center rounded-full border border-red-800/70 bg-red-950/60 px-2.5 py-0.5 font-mono text-xs font-medium text-red-300">
                  Risk {run.riskScore}
                </span>
              )}
            </div>
            <p className="mt-1 font-mono text-xs text-muted-foreground">
              {run.id}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs text-neutral-300">
            {run.status === "running" && <KillRunButton runId={run.id} />}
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

      {/* Incident Banner */}
      {runIncidents.length > 0 && (
        <div className="rounded-xl border border-red-900/70 bg-red-950/20 p-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-red-200">
            <AlertTriangle className="h-4 w-4 text-red-400" />
            <span>
              {runIncidents.length} Incident
              {runIncidents.length === 1 ? "" : "s"} Detected in This Run
            </span>
          </div>
          <div className="mt-3 space-y-2">
            {runIncidents.map((inc) => (
              <Link
                key={inc.id}
                href={`/dashboard/incidents/${inc.id}`}
                className="flex items-center justify-between gap-3 rounded-lg border border-neutral-800/80 bg-neutral-950/60 px-3 py-2 text-xs transition-colors hover:border-neutral-700"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className={`inline-flex shrink-0 items-center rounded border px-1.5 py-0.5 text-[10px] font-medium uppercase ${
                      SEVERITY_BADGE[inc.severity] ?? SEVERITY_BADGE.low
                    }`}
                  >
                    {inc.severity}
                  </span>
                  <span className="truncate font-medium text-neutral-100">
                    {inc.title}
                  </span>
                </div>
                <span className="shrink-0 capitalize text-muted-foreground">
                  {inc.status}
                </span>
              </Link>
            ))}
          </div>
        </div>
      )}

      {/* Events List / Replay */}
      <div className="overflow-hidden rounded-xl border border-border bg-card">
        <div className="flex items-center justify-between border-b border-border bg-neutral-900/40 px-4 py-3">
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Execution Trace ({runEvents.length} events)
          </span>

          <div className="inline-flex rounded-lg border border-border bg-neutral-950 p-0.5">
            <Link
              href={`/dashboard/runs/${run.id}`}
              className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                activeView === "trace"
                  ? "bg-accent text-accent-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Trace
            </Link>
            <Link
              href={`/dashboard/runs/${run.id}?view=replay`}
              className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                activeView === "replay"
                  ? "bg-accent text-accent-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Replay
            </Link>
          </div>
        </div>

        {activeView === "replay" ? (
          <div className="p-4">
            <ReplayViewer
              events={runEvents.map((e) => ({
                id: e.id,
                type: e.type,
                name: e.name,
                model: e.model,
                input: e.input,
                output: e.output,
                durationMs: e.durationMs,
                tokensIn: e.tokensIn,
                tokensOut: e.tokensOut,
                costUsd: e.costUsd,
                riskScore: e.riskScore,
                createdAt: e.createdAt.toISOString(),
              }))}
              incidents={runIncidents.map((inc) => ({
                id: inc.id,
                title: inc.title,
                severity: inc.severity,
                evidence: Array.isArray(inc.evidence) ? inc.evidence : [],
              }))}
            />
          </div>
        ) : runEvents.length === 0 ? (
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
              const riskHighlight = getRiskBorderAndChip(evt.riskScore);

              return (
                <div
                  key={evt.id}
                  className={`space-y-3 p-4 ${riskHighlight?.borderClass ?? ""}`}
                >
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
                      {riskHighlight && (
                        <span
                          className={`inline-flex items-center rounded border px-2 py-0.5 font-mono text-[11px] font-medium ${riskHighlight.chipClass}`}
                        >
                          Risk {evt.riskScore}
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
