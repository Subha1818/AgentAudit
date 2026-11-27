import { DollarSign, TrendingUp } from "lucide-react";

export default function CostsPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-foreground">
          <DollarSign className="h-6 w-6 text-violet-400" /> Costs & Usage
        </h1>
        <p className="text-sm text-muted-foreground">
          Breakdown of LLM token spend, execution compute, and budgeting guardrails.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <div className="rounded-xl border border-border bg-card p-5">
          <span className="text-xs font-medium text-muted-foreground">Monthly Burn Rate</span>
          <div className="mt-2 text-2xl font-bold text-foreground">$184.20</div>
          <span className="mt-1 flex items-center gap-1 text-xs text-emerald-400">
            <TrendingUp className="h-3 w-3" /> 18% under $250 cap
          </span>
        </div>
        <div className="rounded-xl border border-border bg-card p-5">
          <span className="text-xs font-medium text-muted-foreground">Total Prompt Tokens</span>
          <div className="mt-2 text-2xl font-bold text-foreground">3.2M</div>
          <span className="mt-1 block text-xs text-muted-foreground">
            Across 4 registered agents
          </span>
        </div>
        <div className="rounded-xl border border-border bg-card p-5">
          <span className="text-xs font-medium text-muted-foreground">Total Completion Tokens</span>
          <div className="mt-2 text-2xl font-bold text-foreground">840K</div>
          <span className="mt-1 block text-xs text-muted-foreground">Avg cost $0.004 per task</span>
        </div>
      </div>
    </div>
  );
}
