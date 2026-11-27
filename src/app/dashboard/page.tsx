import Link from "next/link";
import { PlayCircle, AlertTriangle, CheckSquare, DollarSign, ArrowUpRight } from "lucide-react";

export default function DashboardPage() {
  const stats = [
    {
      name: "Active Agent Runs",
      value: "14",
      change: "+3 past hour",
      icon: PlayCircle,
      href: "/dashboard/runs",
    },
    {
      name: "Flagged Incidents",
      value: "2",
      change: "1 requires review",
      icon: AlertTriangle,
      href: "/dashboard/incidents",
      alert: true,
    },
    {
      name: "Pending Approvals",
      value: "5",
      change: "Awaiting human action",
      icon: CheckSquare,
      href: "/dashboard/approvals",
    },
    {
      name: "Estimated Token Cost",
      value: "$42.80",
      change: "Within budget",
      icon: DollarSign,
      href: "/dashboard/costs",
    },
  ];

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">Dashboard Overview</h1>
        <p className="text-sm text-muted-foreground">
          Real-time health, compliance, and runtime traces of autonomous agent fleets.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {stats.map((stat) => {
          const Icon = stat.icon;
          return (
            <Link
              key={stat.name}
              href={stat.href}
              className="group rounded-xl border border-border bg-card p-5 shadow-sm transition-colors hover:border-neutral-700"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-muted-foreground">{stat.name}</span>
                <Icon
                  className={`h-4 w-4 ${stat.alert ? "text-amber-500" : "text-muted-foreground"}`}
                />
              </div>
              <div className="mt-3 flex items-baseline justify-between">
                <span className="text-2xl font-bold tracking-tight text-foreground">
                  {stat.value}
                </span>
                <span className="flex items-center text-xs text-muted-foreground group-hover:text-foreground">
                  Details <ArrowUpRight className="ml-0.5 h-3 w-3" />
                </span>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">{stat.change}</p>
            </Link>
          );
        })}
      </div>

      {/* Quick Navigation Cards */}
      <div className="rounded-xl border border-border bg-card p-6">
        <h2 className="text-lg font-semibold text-foreground">Navigation & Modules</h2>
        <p className="mb-4 text-sm text-muted-foreground">
          Access specific audit telemetry streams below:
        </p>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Link
            href="/dashboard/runs"
            className="rounded-lg border border-border/80 bg-neutral-900/40 p-4 transition-colors hover:bg-neutral-900"
          >
            <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <PlayCircle className="h-4 w-4 text-emerald-400" /> Runs
            </h3>
            <p className="mt-1 text-xs text-muted-foreground">
              Trace execution steps, tools, reasoning chains, and agent outputs.
            </p>
          </Link>

          <Link
            href="/dashboard/incidents"
            className="rounded-lg border border-border/80 bg-neutral-900/40 p-4 transition-colors hover:bg-neutral-900"
          >
            <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <AlertTriangle className="h-4 w-4 text-amber-400" /> Incidents
            </h3>
            <p className="mt-1 text-xs text-muted-foreground">
              Investigate policy violations, looping behavior, and unexpected tool calls.
            </p>
          </Link>

          <Link
            href="/dashboard/approvals"
            className="rounded-lg border border-border/80 bg-neutral-900/40 p-4 transition-colors hover:bg-neutral-900"
          >
            <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <CheckSquare className="h-4 w-4 text-sky-400" /> Approvals
            </h3>
            <p className="mt-1 text-xs text-muted-foreground">
              Review and authorize sensitive operations before agents commit them.
            </p>
          </Link>

          <Link
            href="/dashboard/costs"
            className="rounded-lg border border-border/80 bg-neutral-900/40 p-4 transition-colors hover:bg-neutral-900"
          >
            <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <DollarSign className="h-4 w-4 text-violet-400" /> Costs
            </h3>
            <p className="mt-1 text-xs text-muted-foreground">
              Track token usage, API expenses, and per-agent resource allocation.
            </p>
          </Link>

          <Link
            href="/dashboard/settings"
            className="rounded-lg border border-border/80 bg-neutral-900/40 p-4 transition-colors hover:bg-neutral-900"
          >
            <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <span className="flex h-4 w-4 items-center justify-center font-mono text-xs">⚙</span>{" "}
              Settings
            </h3>
            <p className="mt-1 text-xs text-muted-foreground">
              Configure guardrail thresholds, team memberships, API keys, and webhooks.
            </p>
          </Link>
        </div>
      </div>
    </div>
  );
}
