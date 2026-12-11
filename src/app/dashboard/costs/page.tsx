import Link from "next/link";
import { redirect } from "next/navigation";
import { and, desc, eq, gte, inArray } from "drizzle-orm";
import {
  Activity,
  AlertTriangle,
  Cpu,
  DollarSign,
  Flame,
  PlayCircle,
} from "lucide-react";
import { db } from "@/db";
import { events, runs } from "@/db/schema";
import {
  aggregateSpendByAgent,
  aggregateSpendByModel,
  bucketSpendOverTime,
  computeCostSummary,
  getRangeStartDate,
  parseCostRange,
  topExpensiveRuns,
  type CostRange,
} from "@/lib/costs";
import { getProject, getSession } from "@/lib/session";
import { AutoRefresh } from "@/components/auto-refresh";

export const dynamic = "force-dynamic";

const RANGES: Array<{ value: CostRange; label: string }> = [
  { value: "24h", label: "24h" },
  { value: "7d", label: "7d" },
  { value: "30d", label: "30d" },
  { value: "all", label: "All" },
];

const STATUS_BADGE: Record<string, string> = {
  running: "border-sky-800/70 bg-sky-950/60 text-sky-300",
  success: "border-emerald-800/70 bg-emerald-950/60 text-emerald-300",
  failed: "border-red-800/70 bg-red-950/60 text-red-300",
  blocked: "border-orange-800/70 bg-orange-950/60 text-orange-300",
  killed: "border-red-900/80 bg-red-950/80 text-red-400",
};

function formatUsd(value: number): string {
  if (!Number.isFinite(value) || value === 0) return "$0.0000";
  if (value < 0.0001) return "<$0.0001";
  return `$${value.toFixed(4)}`;
}

export default async function CostsPage({
  searchParams,
}: {
  searchParams: Promise<{ range?: string }>;
}) {
  const session = await getSession();
  if (!session?.user?.id) {
    redirect("/");
  }

  const project = await getProject(session.user.id);
  const { range: rawRange } = await searchParams;
  const range = parseCostRange(rawRange);
  const since = getRangeStartDate(range);

  const whereRuns = since
    ? and(eq(runs.projectId, project.id), gte(runs.startedAt, since))
    : eq(runs.projectId, project.id);

  const projectRuns = await db
    .select({
      id: runs.id,
      agentName: runs.agentName,
      status: runs.status,
      startedAt: runs.startedAt,
      totalTokens: runs.totalTokens,
      totalCostUsd: runs.totalCostUsd,
    })
    .from(runs)
    .where(whereRuns)
    .orderBy(desc(runs.startedAt));

  const runIds = projectRuns.map((r) => r.id);
  const llmEvents =
    runIds.length > 0
      ? await db
          .select({
            runId: events.runId,
            type: events.type,
            model: events.model,
            tokensIn: events.tokensIn,
            tokensOut: events.tokensOut,
            costUsd: events.costUsd,
          })
          .from(events)
          .where(
            and(
              inArray(events.runId, runIds),
              eq(events.type, "llm_call")
            )
          )
      : [];

  const summary = computeCostSummary(projectRuns);
  const timeBuckets = bucketSpendOverTime(projectRuns, range);
  const byAgent = aggregateSpendByAgent(projectRuns);
  const byModel = aggregateSpendByModel(llmEvents);
  const topRuns = topExpensiveRuns(projectRuns, llmEvents, 10);

  const maxBucketSpend = Math.max(
    ...timeBuckets.map((b) => b.spendUsd),
    0
  );
  const maxAgentMetric = Math.max(
    ...byAgent.map((a) => (summary.totalSpendUsd > 0 ? a.spendUsd : a.tokens)),
    1
  );
  const maxModelMetric = Math.max(
    ...byModel.map((m) => (summary.totalSpendUsd > 0 ? m.spendUsd : m.tokens)),
    1
  );

  return (
    <div className="space-y-6">
      {/* Header + Range Switcher */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-foreground">
            <DollarSign className="h-6 w-6 text-emerald-400" /> Costs &amp; Usage
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Token spend, wasted compute, and model breakdown for{" "}
            <span className="font-medium text-neutral-300">{project.name}</span>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div
            className="inline-flex rounded-lg border border-border bg-card p-1"
            role="navigation"
            aria-label="Time range"
          >
            {RANGES.map((item) => {
              const active = range === item.value;
              return (
                <Link
                  key={item.value}
                  href={`/dashboard/costs?range=${item.value}`}
                  className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                    active
                      ? "bg-accent text-accent-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </div>
          <AutoRefresh intervalMs={15000} />
        </div>
      </div>

      {/* Stat Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="rounded-xl border border-border bg-card p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-muted-foreground">
              Total Spend
            </span>
            <DollarSign className="h-4 w-4 text-emerald-400" />
          </div>
          <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-foreground">
            {formatUsd(summary.totalSpendUsd)}
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            Server-computed USD
          </p>
        </div>

        <div className="rounded-xl border border-border bg-card p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-muted-foreground">
              Total Tokens
            </span>
            <Cpu className="h-4 w-4 text-sky-400" />
          </div>
          <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-foreground">
            {summary.totalTokens.toLocaleString()}
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            {llmEvents.length.toLocaleString()} LLM call
            {llmEvents.length === 1 ? "" : "s"}
          </p>
        </div>

        <div className="rounded-xl border border-border bg-card p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-muted-foreground">
              Runs
            </span>
            <PlayCircle className="h-4 w-4 text-neutral-400" />
          </div>
          <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-foreground">
            {summary.totalRuns.toLocaleString()}
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            Selected range ({range})
          </p>
        </div>

        <div className="rounded-xl border border-border bg-card p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-muted-foreground">
              Avg Cost / Run
            </span>
            <Activity className="h-4 w-4 text-neutral-400" />
          </div>
          <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-foreground">
            {formatUsd(summary.avgCostPerRunUsd)}
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            Across {summary.totalRuns} run{summary.totalRuns === 1 ? "" : "s"}
          </p>
        </div>

        <div className="rounded-xl border border-border bg-card p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-muted-foreground">
              Wasted Spend
            </span>
            <Flame className="h-4 w-4 text-amber-400" />
          </div>
          <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-amber-300">
            {formatUsd(summary.wastedSpendUsd)}
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            {summary.wastedPct.toFixed(1)}% of total (failed/killed/blocked)
          </p>
        </div>
      </div>

      <p className="text-xs text-muted-foreground">
        Note: Scripted demo runs use a zero-cost model (
        <code className="rounded bg-neutral-900 px-1 py-0.5 font-mono text-neutral-300">
          scripted-demo
        </code>
        ), so token and LLM call counts are tracked even when USD cost is $0.0000.
      </p>

      {projectRuns.length === 0 ? (
        <div className="rounded-xl border border-border bg-card p-12 text-center">
          <AlertTriangle className="mx-auto h-6 w-6 text-neutral-500" />
          <h2 className="mt-3 text-sm font-semibold text-foreground">
            No cost or usage data in this range
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Run an agent or switch the time range above to inspect spend.
          </p>
        </div>
      ) : (
        <>
          {/* Chart 1: Spend Over Time (SVG) */}
          <div className="rounded-xl border border-border bg-card p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Spend Over Time ({range === "24h" ? "Hourly UTC" : "Daily UTC"})
              </h2>
              <span className="font-mono text-xs text-muted-foreground">
                Max {formatUsd(maxBucketSpend)}
              </span>
            </div>

            {timeBuckets.length > 0 ? (
              <div className="w-full overflow-x-auto">
                <svg
                  viewBox={`0 0 ${Math.max(timeBuckets.length * 28, 300)} 140`}
                  className="h-40 w-full"
                  role="img"
                  aria-label="Spend over time bar chart"
                >
                  <line
                    x1="0"
                    y1="115"
                    x2={Math.max(timeBuckets.length * 28, 300)}
                    y2="115"
                    stroke="currentColor"
                    className="text-neutral-800"
                    strokeWidth="1"
                  />
                  {timeBuckets.map((bucket, idx) => {
                    const barWidth = 18;
                    const gap = 10;
                    const x = idx * (barWidth + gap) + 6;
                    const ratio =
                      maxBucketSpend > 0 ? bucket.spendUsd / maxBucketSpend : 0;
                    const barHeight =
                      bucket.spendUsd > 0 ? Math.max(4, Math.round(ratio * 95)) : 2;
                    const y = 115 - barHeight;
                    const showLabel =
                      timeBuckets.length <= 12 ||
                      idx % Math.ceil(timeBuckets.length / 8) === 0;

                    return (
                      <g key={bucket.key}>
                        <rect
                          x={x}
                          y={y}
                          width={barWidth}
                          height={barHeight}
                          rx="3"
                          className={
                            bucket.spendUsd > 0
                              ? "fill-emerald-500/80"
                              : bucket.runs > 0
                                ? "fill-sky-500/40"
                                : "fill-neutral-800"
                          }
                        >
                          <title>
                            {`${bucket.key}: ${formatUsd(bucket.spendUsd)} (${bucket.runs} runs)`}
                          </title>
                        </rect>
                        {showLabel && (
                          <text
                            x={x + barWidth / 2}
                            y="132"
                            textAnchor="middle"
                            className="fill-neutral-500 font-mono text-[9px]"
                          >
                            {bucket.label}
                          </text>
                        )}
                      </g>
                    );
                  })}
                </svg>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">No buckets available.</p>
            )}
          </div>

          {/* Chart 2: Spend by Model & Spend by Agent */}
          <div className="grid gap-6 lg:grid-cols-2">
            {/* Spend by Model */}
            <div className="rounded-xl border border-border bg-card p-5 space-y-4">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Spend by Model
              </h2>
              {byModel.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No LLM calls recorded in this range.
                </p>
              ) : (
                <div className="space-y-3">
                  {byModel.slice(0, 8).map((item) => {
                    const metric =
                      summary.totalSpendUsd > 0 ? item.spendUsd : item.tokens;
                    const widthPct = Math.max(
                      4,
                      Math.round((metric / maxModelMetric) * 100)
                    );
                    return (
                      <div key={item.model} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-mono text-foreground">
                            {item.model}
                          </span>
                          <span className="font-mono tabular-nums text-muted-foreground">
                            {formatUsd(item.spendUsd)} &middot;{" "}
                            {item.tokens.toLocaleString()} tok ({item.calls}{" "}
                            calls)
                          </span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-neutral-900">
                          <div
                            className="h-full rounded-full bg-sky-500/80"
                            style={{ width: `${widthPct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Spend by Agent */}
            <div className="rounded-xl border border-border bg-card p-5 space-y-4">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Spend by Agent
              </h2>
              <div className="space-y-3">
                {byAgent.slice(0, 8).map((item) => {
                  const metric =
                    summary.totalSpendUsd > 0 ? item.spendUsd : item.tokens;
                  const widthPct = Math.max(
                    4,
                    Math.round((metric / maxAgentMetric) * 100)
                  );
                  return (
                    <div key={item.agentName} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-foreground">
                          {item.agentName}
                        </span>
                        <span className="font-mono tabular-nums text-muted-foreground">
                          {formatUsd(item.spendUsd)} &middot;{" "}
                          {item.tokens.toLocaleString()} tok ({item.runs} runs)
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-neutral-900">
                        <div
                          className="h-full rounded-full bg-emerald-500/80"
                          style={{ width: `${widthPct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Top 10 Most Expensive Runs */}
          <div className="overflow-hidden rounded-xl border border-border bg-card">
            <div className="border-b border-border bg-neutral-900/40 px-4 py-3">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Top 10 Most Expensive Runs
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-border bg-neutral-900/40 text-xs font-medium text-muted-foreground">
                    <th className="px-4 py-3">Agent</th>
                    <th className="px-4 py-3">Model(s)</th>
                    <th className="px-4 py-3 text-right">Tokens</th>
                    <th className="px-4 py-3 text-right">Cost</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Run</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {topRuns.map((run) => (
                    <tr
                      key={run.id}
                      className="transition-colors hover:bg-neutral-900/40"
                    >
                      <td className="px-4 py-3 font-medium text-foreground">
                        {run.agentName}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-muted-foreground">
                        {run.models.length > 0 ? run.models.join(", ") : "—"}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-xs tabular-nums text-neutral-300">
                        {run.totalTokens.toLocaleString()}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-xs tabular-nums text-neutral-200">
                        {formatUsd(run.costUsd)}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium capitalize ${
                            STATUS_BADGE[run.status] ??
                            "border-neutral-800 bg-neutral-900 text-neutral-300"
                          }`}
                        >
                          {run.status}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-xs">
                        <Link
                          href={`/dashboard/runs/${run.id}`}
                          className="text-sky-400 hover:underline"
                        >
                          {run.id.slice(0, 8)}...
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
