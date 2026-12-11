import Link from "next/link";
import { redirect } from "next/navigation";
import { and, desc, eq, gte, sql } from "drizzle-orm";
import {
  PlayCircle,
  AlertTriangle,
  DollarSign,
  Activity,
  ArrowUpRight,
} from "lucide-react";
import { db } from "@/db";
import { incidents, runs } from "@/db/schema";
import { bucketSpendOverTime, computeCostSummary } from "@/lib/costs";
import { getSession, getProject } from "@/lib/session";
import { AutoRefresh } from "@/components/auto-refresh";

export const dynamic = "force-dynamic";

const SEVERITY_BADGE: Record<string, string> = {
  low: "border-neutral-700 bg-neutral-900 text-neutral-300",
  medium: "border-amber-800/70 bg-amber-950/60 text-amber-300",
  high: "border-orange-800/70 bg-orange-950/60 text-orange-300",
  critical: "border-red-800/70 bg-red-950/60 text-red-300",
};

const RUN_STATUS_BADGE: Record<string, string> = {
  running: "border-sky-800/70 bg-sky-950/60 text-sky-300",
  success: "border-emerald-800/70 bg-emerald-950/60 text-emerald-300",
  failed: "border-red-800/70 bg-red-950/60 text-red-300",
  blocked: "border-orange-800/70 bg-orange-950/60 text-orange-300",
  killed: "border-red-900/80 bg-red-950/80 text-red-400",
};

function formatCost(costUsd: string | number): string {
  const value = Number(costUsd);
  if (!Number.isFinite(value) || value === 0) return "$0.0000";
  if (value < 0.0001) return "<$0.0001";
  return `$${value.toFixed(4)}`;
}

export default async function DashboardPage() {
  const session = await getSession();
  if (!session?.user?.id) {
    redirect("/");
  }

  const project = await getProject(session.user.id);
  const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const since7d = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

  const [
    [runs24hStats],
    [incidentStats],
    recentIncidents,
    recentRuns,
    runs7d,
  ] = await Promise.all([
    db
      .select({
        totalRuns: sql<number>`count(*)::int`,
        failedRuns: sql<number>`count(*) filter (where ${runs.status} in ('failed', 'blocked', 'killed'))::int`,
        totalCost: sql<string>`coalesce(sum(${runs.totalCostUsd}), 0)::numeric(12,6)`,
      })
      .from(runs)
      .where(
        and(eq(runs.projectId, project.id), gte(runs.startedAt, since24h))
      ),
    db
      .select({
        openCount: sql<number>`count(*) filter (where ${incidents.status} = 'open')::int`,
        criticalCount: sql<number>`count(*) filter (where ${incidents.status} = 'open' and ${incidents.severity} = 'critical')::int`,
      })
      .from(incidents)
      .where(eq(incidents.projectId, project.id)),
    db
      .select({
        id: incidents.id,
        title: incidents.title,
        severity: incidents.severity,
        status: incidents.status,
        createdAt: incidents.createdAt,
        runId: incidents.runId,
      })
      .from(incidents)
      .where(eq(incidents.projectId, project.id))
      .orderBy(desc(incidents.createdAt))
      .limit(5),
    db
      .select()
      .from(runs)
      .where(eq(runs.projectId, project.id))
      .orderBy(desc(runs.startedAt))
      .limit(5),
    db
      .select({
        id: runs.id,
        agentName: runs.agentName,
        status: runs.status,
        startedAt: runs.startedAt,
        totalTokens: runs.totalTokens,
        totalCostUsd: runs.totalCostUsd,
      })
      .from(runs)
      .where(
        and(eq(runs.projectId, project.id), gte(runs.startedAt, since7d))
      ),
  ]);

  const spendBuckets7d = bucketSpendOverTime(runs7d, "7d");
  const spendSummary7d = computeCostSummary(runs7d);
  const maxSparkSpend = Math.max(...spendBuckets7d.map((b) => b.spendUsd), 0);

  const totalRuns24h = runs24hStats?.totalRuns ?? 0;
  const failedRuns24h = runs24hStats?.failedRuns ?? 0;
  const failureRate =
    totalRuns24h > 0 ? Math.round((failedRuns24h / totalRuns24h) * 100) : 0;
  const openIncidents = incidentStats?.openCount ?? 0;
  const criticalIncidents = incidentStats?.criticalCount ?? 0;
  const cost24h = runs24hStats?.totalCost ?? "0";

  const stats = [
    {
      name: "Runs (24h)",
      value: totalRuns24h.toLocaleString(),
      sub: "Last 24 hours",
      icon: PlayCircle,
      href: "/dashboard/runs",
    },
    {
      name: "Open Incidents",
      value: openIncidents.toLocaleString(),
      sub: `${criticalIncidents} critical`,
      icon: AlertTriangle,
      href: "/dashboard/incidents",
      alert: openIncidents > 0,
    },
    {
      name: "Cost (24h)",
      value: formatCost(cost24h),
      sub: "Server-computed USD",
      icon: DollarSign,
      href: "/dashboard/costs",
    },
    {
      name: "Failure Rate (24h)",
      value: `${failureRate}%`,
      sub: `${failedRuns24h} of ${totalRuns24h} failed/stopped`,
      icon: Activity,
      href: "/dashboard/runs",
    },
  ];

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Dashboard Overview
          </h1>
          <p className="text-sm text-muted-foreground">
            Real-time health, incidents, and runtime traces for{" "}
            <span className="font-medium text-neutral-300">{project.name}</span>
            .
          </p>
        </div>
        <AutoRefresh intervalMs={15000} />
      </div>

      {/* Stat Cards */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {stats.map((stat) => {
          const Icon = stat.icon;
          return (
            <Link
              key={stat.name}
              href={stat.href}
              className="group rounded-xl border border-border bg-card p-5 transition-colors hover:border-neutral-700"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-muted-foreground">
                  {stat.name}
                </span>
                <Icon
                  className={`h-4 w-4 ${stat.alert ? "text-amber-400" : "text-muted-foreground"}`}
                />
              </div>
              <div className="mt-3 flex items-baseline justify-between">
                <span className="font-mono text-2xl font-bold tracking-tight tabular-nums text-foreground">
                  {stat.value}
                </span>
                <span className="flex items-center text-xs text-muted-foreground group-hover:text-foreground">
                  View <ArrowUpRight className="ml-0.5 h-3 w-3" />
                </span>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">{stat.sub}</p>
            </Link>
          );
        })}
      </div>

      {/* Spend, last 7 days sparkline */}
      <Link
        href="/dashboard/costs?range=7d"
        className="group flex flex-col justify-between gap-4 rounded-xl border border-border bg-card p-5 transition-colors hover:border-neutral-700 sm:flex-row sm:items-center"
      >
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
            <span>Spend, last 7 days</span>
            <ArrowUpRight className="h-3.5 w-3.5 opacity-60 group-hover:opacity-100" />
          </div>
          <div className="flex items-baseline gap-3">
            <span className="font-mono text-xl font-bold tabular-nums text-foreground">
              {formatCost(spendSummary7d.totalSpendUsd)}
            </span>
            <span className="font-mono text-xs text-muted-foreground">
              {spendSummary7d.totalTokens.toLocaleString()} tokens &middot;{" "}
              {spendSummary7d.totalRuns} runs
            </span>
          </div>
        </div>

        <svg
          viewBox="0 0 140 36"
          className="h-9 w-36 shrink-0"
          role="img"
          aria-label="Spend last 7 days sparkline"
        >
          {spendBuckets7d.map((bucket, idx) => {
            const ratio =
              maxSparkSpend > 0 ? bucket.spendUsd / maxSparkSpend : 0;
            const h = bucket.spendUsd > 0 ? Math.max(4, Math.round(ratio * 30)) : 2;
            const x = idx * 20 + 2;
            const y = 34 - h;
            return (
              <rect
                key={bucket.key}
                x={x}
                y={y}
                width="14"
                height={h}
                rx="2"
                className={
                  bucket.spendUsd > 0
                    ? "fill-emerald-500/80"
                    : bucket.runs > 0
                      ? "fill-sky-500/40"
                      : "fill-neutral-800"
                }
              />
            );
          })}
        </svg>
      </Link>

      {/* Recent Incidents & Recent Runs */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Recent Incidents */}
        <div className="overflow-hidden rounded-xl border border-border bg-card">
          <div className="flex items-center justify-between border-b border-border bg-neutral-900/40 px-4 py-3">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Recent Incidents
            </h2>
            <Link
              href="/dashboard/incidents"
              className="text-xs text-muted-foreground hover:text-foreground"
            >
              View all
            </Link>
          </div>
          {recentIncidents.length === 0 ? (
            <div className="p-8 text-center text-xs text-muted-foreground">
              No incidents detected yet.
            </div>
          ) : (
            <div className="divide-y divide-border">
              {recentIncidents.map((inc) => (
                <Link
                  key={inc.id}
                  href={`/dashboard/incidents/${inc.id}`}
                  className="flex items-center justify-between gap-4 px-4 py-3 transition-colors hover:bg-neutral-900/40"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2">
                      <span
                        className={`inline-flex shrink-0 items-center rounded border px-1.5 py-0.5 text-[10px] font-medium uppercase ${
                          SEVERITY_BADGE[inc.severity] ?? SEVERITY_BADGE.low
                        }`}
                      >
                        {inc.severity}
                      </span>
                      <span className="truncate text-sm font-medium text-foreground">
                        {inc.title}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {new Date(inc.createdAt).toLocaleString()}
                    </p>
                  </div>
                  <span className="shrink-0 text-xs capitalize text-muted-foreground">
                    {inc.status}
                  </span>
                </Link>
              ))}
            </div>
          )}
        </div>

        {/* Recent Runs */}
        <div className="overflow-hidden rounded-xl border border-border bg-card">
          <div className="flex items-center justify-between border-b border-border bg-neutral-900/40 px-4 py-3">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Recent Runs
            </h2>
            <Link
              href="/dashboard/runs"
              className="text-xs text-muted-foreground hover:text-foreground"
            >
              View all
            </Link>
          </div>
          {recentRuns.length === 0 ? (
            <div className="p-8 text-center text-xs text-muted-foreground">
              No runs recorded yet.
            </div>
          ) : (
            <div className="divide-y divide-border">
              {recentRuns.map((run) => {
                const mode = (run.metadata as { mode?: unknown } | null)?.mode;
                return (
                  <Link
                    key={run.id}
                    href={`/dashboard/runs/${run.id}`}
                    className="flex items-center justify-between gap-4 px-4 py-3 transition-colors hover:bg-neutral-900/40"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-sm font-medium text-foreground">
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
                      <p className="font-mono text-xs tabular-nums text-muted-foreground">
                        {run.totalTokens.toLocaleString()} tok &middot;{" "}
                        {formatCost(run.totalCostUsd)}
                      </p>
                    </div>
                    <span
                      className={`inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-[11px] font-medium capitalize ${
                        RUN_STATUS_BADGE[run.status] ??
                        "border-neutral-800 bg-neutral-900 text-neutral-300"
                      }`}
                    >
                      {run.status}
                    </span>
                  </Link>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
