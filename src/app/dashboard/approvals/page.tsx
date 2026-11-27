import { CheckSquare, Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function ApprovalsPage() {
  const dummyApprovals = [
    {
      id: "appr_101",
      agent: "DevOps-Deployer",
      action: "Execute `terraform apply` on production cluster",
      risk: "Critical",
      requestedAt: "5 mins ago",
    },
    {
      id: "appr_102",
      agent: "EmailCampaign-Agent",
      action: "Send batch update email to 12,400 customers",
      risk: "Medium",
      requestedAt: "12 mins ago",
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-foreground">
          <CheckSquare className="h-6 w-6 text-sky-400" /> Approvals
        </h1>
        <p className="text-sm text-muted-foreground">
          Human-in-the-loop permission requests waiting for authorization.
        </p>
      </div>

      <div className="grid gap-4">
        {dummyApprovals.map((item) => (
          <div key={item.id} className="rounded-xl border border-border bg-card p-5">
            <div className="flex items-start justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs text-neutral-400">{item.id}</span>
                  <span className="rounded border border-amber-800 bg-amber-950 px-2 py-0.5 text-xs font-semibold uppercase text-amber-300">
                    {item.risk} Risk
                  </span>
                </div>
                <h3 className="mt-2 text-base font-semibold text-foreground">{item.action}</h3>
                <p className="mt-1 text-xs text-muted-foreground">
                  Requested by <span className="font-medium text-neutral-300">{item.agent}</span>{" "}
                  &bull; {item.requestedAt}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  className="border-red-900 text-red-400 hover:bg-red-950"
                >
                  <X className="mr-1 h-3.5 w-3.5" /> Reject
                </Button>
                <Button size="sm" className="bg-emerald-600 text-white hover:bg-emerald-500">
                  <Check className="mr-1 h-3.5 w-3.5" /> Approve
                </Button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
