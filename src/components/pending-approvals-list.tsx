"use client";

import { useOptimistic, useTransition } from "react";
import Link from "next/link";
import { Check, Clock, ExternalLink, Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ApprovalCountdown } from "@/components/approval-countdown";
import { approveRequest, denyRequest } from "@/app/dashboard/approvals/actions";

export interface PendingApprovalItem {
  id: string;
  runId: string;
  toolName: string;
  toolInput: unknown;
  reason: string | null;
  riskScore: number;
  createdAt: string;
  expiresAt: string | null;
  agentName: string;
}

function getRiskBadgeClass(score: number): string {
  if (score >= 90) return "border-red-800/70 bg-red-950/60 text-red-300";
  if (score >= 70) return "border-orange-800/70 bg-orange-950/60 text-orange-300";
  if (score >= 40) return "border-amber-800/70 bg-amber-950/60 text-amber-300";
  return "border-neutral-700 bg-neutral-900 text-neutral-300";
}

export function PendingApprovalsList({
  items,
}: {
  items: PendingApprovalItem[];
}) {
  const [optimisticDecisions, setOptimisticDecision] = useOptimistic<
    Record<string, "approved" | "denied">,
    { id: string; decision: "approved" | "denied" }
  >({}, (state, action) => ({ ...state, [action.id]: action.decision }));
  const [, startTransition] = useTransition();

  const handleDecision = (id: string, decision: "approved" | "denied") => {
    const fd = new FormData();
    fd.set("approvalId", id);

    startTransition(async () => {
      setOptimisticDecision({ id, decision });
      if (decision === "approved") {
        await approveRequest(fd);
      } else {
        await denyRequest(fd);
      }
    });
  };

  if (items.length === 0) {
    return (
      <div className="rounded-xl border border-border bg-card p-10 text-center">
        <p className="text-sm font-medium text-neutral-300">
          No pending approval requests
        </p>
        <p className="mt-1 text-xs text-muted-foreground">
          When an agent attempts a guarded action, it will pause and appear here
          in real time.
        </p>
        <p className="mt-2 text-xs text-neutral-400">
          Start the Prompt-injection scenario from{" "}
          <Link href="/dashboard/runs" className="text-sky-400 hover:underline">
            Runs
          </Link>{" "}
          to see an approval request.
        </p>
      </div>
    );
  }

  return (
    <div className="grid gap-4">
      {items.map((item) => {
        const pendingDecision = optimisticDecisions[item.id];
        const isDeciding = Boolean(pendingDecision);

        return (
          <div
            key={item.id}
            className={`rounded-xl border p-5 transition-all duration-200 ${
              isDeciding
                ? "border-neutral-800 bg-card/50 opacity-65"
                : "border-amber-900/60 bg-card"
            }`}
          >
            <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
              <div className="min-w-0 flex-1 space-y-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-sm font-semibold text-foreground">
                    {item.toolName}
                  </span>
                  <span
                    className={`inline-flex items-center rounded border px-2 py-0.5 font-mono text-xs font-medium tabular-nums ${getRiskBadgeClass(
                      item.riskScore
                    )}`}
                  >
                    Risk {item.riskScore}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    Agent:{" "}
                    <span className="font-medium text-neutral-200">
                      {item.agentName}
                    </span>
                  </span>
                  <Link
                    href={`/dashboard/runs/${item.runId}`}
                    className="inline-flex items-center gap-1 text-xs text-sky-400 hover:underline"
                  >
                    Inspect run <ExternalLink className="h-3 w-3" />
                  </Link>
                </div>

                {item.reason && (
                  <p className="text-sm text-amber-200/90">{item.reason}</p>
                )}

                <div className="flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5 text-muted-foreground" />
                  <ApprovalCountdown
                    createdAt={item.createdAt}
                    expiresAt={item.expiresAt}
                  />
                </div>

                {item.toolInput !== null && item.toolInput !== undefined && (
                  <pre className="max-h-48 overflow-auto rounded-lg border border-neutral-800 bg-neutral-950 p-3 font-mono text-xs text-neutral-300">
                    {JSON.stringify(item.toolInput, null, 2)}
                  </pre>
                )}
              </div>

              <div className="flex shrink-0 items-center gap-3">
                <Button
                  type="button"
                  size="lg"
                  variant="outline"
                  disabled={isDeciding}
                  onClick={() => handleDecision(item.id, "denied")}
                  className="border-red-800/80 bg-red-950/30 text-red-300 hover:bg-red-950 hover:text-red-200 active:scale-[0.97] transition-transform"
                >
                  {pendingDecision === "denied" ? (
                    <>
                      <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                      Denying...
                    </>
                  ) : (
                    <>
                      <X className="mr-1.5 h-4 w-4" /> Deny
                    </>
                  )}
                </Button>
                <Button
                  type="button"
                  size="lg"
                  disabled={isDeciding}
                  onClick={() => handleDecision(item.id, "approved")}
                  className="bg-emerald-600 text-white hover:bg-emerald-500 active:scale-[0.97] transition-transform"
                >
                  {pendingDecision === "approved" ? (
                    <>
                      <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                      Approving...
                    </>
                  ) : (
                    <>
                      <Check className="mr-1.5 h-4 w-4" /> Approve
                    </>
                  )}
                </Button>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
