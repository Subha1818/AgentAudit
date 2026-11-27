import { PlayCircle, Clock, ChevronRight } from "lucide-react";

export default function RunsPage() {
  const dummyRuns = [
    {
      id: "run_8f92a10",
      agent: "CustomerSupport-Agent",
      status: "Completed",
      latency: "1.2s",
      steps: 4,
      time: "2 mins ago",
    },
    {
      id: "run_7c14b22",
      agent: "CodeRefactor-Bot",
      status: "Running",
      latency: "14.5s",
      steps: 12,
      time: "Just now",
    },
    {
      id: "run_6a89e41",
      agent: "DataExtraction-Worker",
      status: "Completed",
      latency: "3.8s",
      steps: 6,
      time: "10 mins ago",
    },
    {
      id: "run_5e32d19",
      agent: "SQLQuery-Assistant",
      status: "Halted",
      latency: "0.8s",
      steps: 2,
      time: "25 mins ago",
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-foreground">
            <PlayCircle className="h-6 w-6 text-emerald-400" /> Runs
          </h1>
          <p className="text-sm text-muted-foreground">
            Observe every execution run, step breakdown, and decision path.
          </p>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-border bg-card">
        <div className="flex items-center justify-between border-b border-border bg-neutral-900/40 p-4">
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Agent Execution Stream
          </span>
          <span className="text-xs text-muted-foreground">Showing latest 4 runs</span>
        </div>
        <div className="divide-y divide-border">
          {dummyRuns.map((run) => (
            <div
              key={run.id}
              className="flex items-center justify-between p-4 transition-colors hover:bg-neutral-900/30"
            >
              <div className="flex items-center gap-4">
                <span className="font-mono text-xs text-neutral-400">{run.id}</span>
                <div>
                  <div className="text-sm font-medium text-foreground">{run.agent}</div>
                  <div className="mt-0.5 flex items-center gap-3 text-xs text-muted-foreground">
                    <span className="flex items-center gap-1">
                      <Clock className="h-3 w-3" /> {run.latency}
                    </span>
                    <span>{run.steps} steps executed</span>
                    <span>{run.time}</span>
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-4">
                <span
                  className={`rounded-full px-2.5 py-1 text-xs font-medium ${
                    run.status === "Completed"
                      ? "border border-emerald-800 bg-emerald-950 text-emerald-400"
                      : run.status === "Running"
                        ? "animate-pulse border border-sky-800 bg-sky-950 text-sky-400"
                        : "border border-amber-800 bg-amber-950 text-amber-400"
                  }`}
                >
                  {run.status}
                </span>
                <ChevronRight className="h-4 w-4 text-muted-foreground" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
