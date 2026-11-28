import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { and, asc, eq, inArray } from "drizzle-orm";
import {
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  RotateCcw,
  Sparkles,
} from "lucide-react";
import { auth } from "@/auth";
import { db } from "@/db";
import { events, incidents, runs } from "@/db/schema";
import { ensureUserProject } from "@/lib/projects";
import { reopenIncident, resolveIncident } from "../actions";

export const dynamic = "force-dynamic";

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

export default async function IncidentDetailPage({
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

  const [incident] = await db
    .select()
    .from(incidents)
    .where(and(eq(incidents.id, id), eq(incidents.projectId, project.id)))
    .limit(1);

  if (!incident) {
    notFound();
  }

  const [run] = await db
    .select({ id: runs.id, agentName: runs.agentName, status: runs.status })
    .from(runs)
    .where(eq(runs.id, incident.runId))
    .limit(1);

  const evidenceIds = Array.isArray(incident.evidence)
    ? incident.evidence
    : [];
  const evidenceEvents =
    evidenceIds.length > 0
      ? await db
          .select()
          .from(events)
          .where(
            and(
              eq(events.runId, incident.runId),
              inArray(events.id, evidenceIds)
            )
          )
          .orderBy(asc(events.createdAt))
      : [];

  const description =
    (incident.details as { description?: string } | null)?.description ??
    `Rule "${incident.type}" triggered during run ${incident.runId}.`;

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/dashboard/incidents"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Incidents
        </Link>

        <div className="mt-3 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2.5">
              <span
                className={`inline-flex items-center rounded border px-2 py-0.5 text-xs font-medium uppercase ${
                  SEVERITY_BADGE[incident.severity] ?? SEVERITY_BADGE.low
                }`}
              >
                {incident.severity}
              </span>
              <h1 className="text-2xl font-bold tracking-tight text-foreground">
                {incident.title}
              </h1>
              <span
                className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize ${
                  incident.status === "resolved"
                    ? "border-neutral-800 bg-neutral-900 text-neutral-400"
                    : "border-amber-800/60 bg-amber-950/40 text-amber-300"
                }`}
              >
                {incident.status}
              </span>
            </div>
            <p className="text-sm text-neutral-300">{description}</p>
            <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
              <span>
                Rule:{" "}
                <code className="font-mono text-neutral-300">
                  {incident.type}
                </code>
              </span>
              <span>&middot;</span>
              <span>
                Detected {new Date(incident.createdAt).toLocaleString()}
              </span>
              {run && (
                <>
                  <span>&middot;</span>
                  <Link
                    href={`/dashboard/runs/${run.id}`}
                    className="inline-flex items-center gap-1 font-medium text-neutral-200 hover:underline"
                  >
                    Run: {run.agentName} ({run.id.slice(0, 8)}...)
                    <ExternalLink className="h-3 w-3" />
                  </Link>
                </>
              )}
            </div>
          </div>

          <div className="shrink-0">
            {incident.status === "open" ? (
              <form action={resolveIncident.bind(null, incident.id)}>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 rounded-md border border-neutral-700 bg-neutral-900 px-3 py-1.5 text-xs font-medium text-neutral-100 transition-colors hover:bg-neutral-800"
                >
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                  Resolve Incident
                </button>
              </form>
            ) : (
              <form action={reopenIncident.bind(null, incident.id)}>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 rounded-md border border-neutral-800 bg-transparent px-3 py-1.5 text-xs font-medium text-neutral-300 transition-colors hover:bg-neutral-900"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reopen Incident
                </button>
              </form>
            )}
          </div>
        </div>
      </div>

      {/* AI Analysis placeholder card */}
      <div className="rounded-xl border border-border bg-card p-5">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <Sparkles className="h-4 w-4 text-neutral-400" />
            AI Analysis
          </h2>
          <span className="rounded border border-neutral-800 bg-neutral-900 px-2 py-0.5 text-[11px] text-muted-foreground">
            Coming soon
          </span>
        </div>
        <p className="mt-2 text-xs text-muted-foreground">
          {incident.aiSummary ??
            "Automated root-cause triage and remediation summary will appear here."}
        </p>
      </div>

      {/* Evidence Events */}
      <div className="overflow-hidden rounded-xl border border-border bg-card">
        <div className="flex items-center justify-between border-b border-border bg-neutral-900/40 px-4 py-3">
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Evidence Events ({evidenceEvents.length})
          </span>
        </div>

        {evidenceEvents.length === 0 ? (
          <div className="p-8 text-center text-xs text-muted-foreground">
            No event evidence attached to this incident.
          </div>
        ) : (
          <div className="divide-y divide-border">
            {evidenceEvents.map((evt, index) => {
              const typeStyle =
                EVENT_TYPE_STYLES[evt.type] ??
                "border-neutral-800 bg-neutral-900 text-neutral-300";
              const totalTokens = (evt.tokensIn ?? 0) + (evt.tokensOut ?? 0);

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
                      {evt.riskScore > 0 && (
                        <span className="rounded border border-red-800/70 bg-red-950/60 px-2 py-0.5 font-mono text-[11px] text-red-300">
                          Risk {evt.riskScore}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-4 font-mono text-xs tabular-nums text-muted-foreground">
                      <span>{formatDurationMs(evt.durationMs)}</span>
                      <span>
                        {totalTokens > 0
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
