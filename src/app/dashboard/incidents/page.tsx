import { AlertTriangle, ShieldAlert } from "lucide-react";

export default function IncidentsPage() {
  const dummyIncidents = [
    {
      id: "inc_019",
      severity: "High",
      agent: "FinancialAssistant",
      title: "Attempted unapproved fund transfer execution",
      status: "Triggered Halt Rule",
      time: "15 mins ago",
    },
    {
      id: "inc_018",
      severity: "Medium",
      agent: "WebScraper-Agent",
      title: "Potential recursive loop detected (25 identical tool invocations)",
      status: "Throttled",
      time: "1 hour ago",
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-foreground">
          <AlertTriangle className="h-6 w-6 text-amber-400" /> Incidents
        </h1>
        <p className="text-sm text-muted-foreground">
          Triaged policy breaches, infinite loops, and guardrail anomalies.
        </p>
      </div>

      <div className="overflow-hidden rounded-xl border border-border bg-card">
        <div className="border-b border-border bg-neutral-900/40 p-4">
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Active Anomalies
          </span>
        </div>
        <div className="divide-y divide-border">
          {dummyIncidents.map((inc) => (
            <div
              key={inc.id}
              className="flex items-center justify-between p-4 hover:bg-neutral-900/30"
            >
              <div className="flex items-start gap-4">
                <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-foreground">{inc.title}</span>
                    <span className="rounded border border-red-900 bg-red-950 px-2 py-0.5 text-xs font-medium text-red-400">
                      {inc.severity}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center gap-3 text-xs text-muted-foreground">
                    <span>Agent: {inc.agent}</span>
                    <span>Status: {inc.status}</span>
                    <span>{inc.time}</span>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
