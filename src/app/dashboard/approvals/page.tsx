import Link from "next/link";
import { redirect } from "next/navigation";
import { and, desc, eq, lt, ne } from "drizzle-orm";
import { CheckSquare, Check, X, ExternalLink, Clock } from "lucide-react";
import { db } from "@/db";
import { approvals, runs, users } from "@/db/schema";
import { getProject, getSession } from "@/lib/session";
import { AutoRefresh } from "@/components/auto-refresh";
import { ApprovalCountdown } from "@/components/approval-countdown";
import { Button } from "@/components/ui/button";
import { approveRequest, denyRequest } from "./actions";

export const dynamic = "force-dynamic";

function getRiskBadgeClass(score: number): string {
  if (score >= 90) return "border-red-800/70 bg-red-950/60 text-red-300";
  if (score >= 70) return "border-orange-800/70 bg-orange-950/60 text-orange-300";
  if (score >= 40) return "border-amber-800/70 bg-amber-950/60 text-amber-300";
  return "border-neutral-700 bg-neutral-900 text-neutral-300";
}

const DECISION_BADGE: Record<string, string> = {
  approved: "border-emerald-800/70 bg-emerald-950/60 text-emerald-300",
  denied: "border-red-800/70 bg-red-950/60 text-red-300",
  expired: "border-neutral-700 bg-neutral-900 text-neutral-400",
};

export default async function ApprovalsPage() {
  const session = await getSession();
  if (!session?.user?.id) {
    redirect("/");
  }

  const project = await getProject(session.user.id);

  // Lazily expire any pending approvals whose expiresAt has passed
  await db
    .update(approvals)
    .set({ status: "expired", decidedAt: new Date() })
    .where(
      and(
        eq(approvals.projectId, project.id),
        eq(approvals.status, "pending"),
        lt(approvals.expiresAt, new Date())
      )
    );

  const [pendingRows, historyRows] = await Promise.all([
    db
      .select({
        id: approvals.id,
        runId: approvals.runId,
        toolName: approvals.toolName,
        toolInput: approvals.toolInput,
        reason: approvals.reason,
        riskScore: approvals.riskScore,
        createdAt: approvals.createdAt,
        expiresAt: approvals.expiresAt,
        agentName: runs.agentName,
      })
      .from(approvals)
      .innerJoin(runs, eq(approvals.runId, runs.id))
      .where(
        and(
          eq(approvals.projectId, project.id),
          eq(approvals.status, "pending")
        )
      )
      .orderBy(desc(approvals.createdAt)),
    db
      .select({
        id: approvals.id,
        runId: approvals.runId,
        toolName: approvals.toolName,
        status: approvals.status,
        riskScore: approvals.riskScore,
        decidedAt: approvals.decidedAt,
        createdAt: approvals.createdAt,
        agentName: runs.agentName,
        deciderName: users.name,
        deciderEmail: users.email,
      })
      .from(approvals)
      .innerJoin(runs, eq(approvals.runId, runs.id))
      .leftJoin(users, eq(approvals.decidedBy, users.id))
      .where(
        and(
          eq(approvals.projectId, project.id),
          ne(approvals.status, "pending")
        )
      )
      .orderBy(desc(approvals.decidedAt), desc(approvals.createdAt))
      .limit(50),
  ]);

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-foreground">
            <CheckSquare className="h-6 w-6 text-amber-400" /> Approvals
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Human-in-the-loop permission gate for sensitive or high-risk tool
            calls.
          </p>
        </div>
        <AutoRefresh intervalMs={2000} />
      </div>

      {/* Pending Section */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Pending ({pendingRows.length})
          </h2>
        </div>

        {pendingRows.length === 0 ? (
          <div className="rounded-xl border border-border bg-card p-10 text-center">
            <p className="text-sm font-medium text-neutral-300">
              No pending approval requests
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              When an agent attempts a guarded action, it will pause and appear
              here in real time.
            </p>
          </div>
        ) : (
          <div className="grid gap-4">
            {pendingRows.map((item) => (
              <div
                key={item.id}
                className="rounded-xl border border-amber-900/60 bg-card p-5"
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
                        createdAt={item.createdAt.toISOString()}
                        expiresAt={item.expiresAt?.toISOString() ?? null}
                      />
                    </div>

                    {item.toolInput !== null && item.toolInput !== undefined && (
                      <pre className="max-h-48 overflow-auto rounded-lg border border-neutral-800 bg-neutral-950 p-3 font-mono text-xs text-neutral-300">
                        {JSON.stringify(item.toolInput, null, 2)}
                      </pre>
                    )}
                  </div>

                  <div className="flex shrink-0 items-center gap-3">
                    <form action={denyRequest}>
                      <input type="hidden" name="approvalId" value={item.id} />
                      <Button
                        type="submit"
                        size="lg"
                        variant="outline"
                        className="border-red-800/80 bg-red-950/30 text-red-300 hover:bg-red-950 hover:text-red-200"
                      >
                        <X className="mr-1.5 h-4 w-4" /> Deny
                      </Button>
                    </form>
                    <form action={approveRequest}>
                      <input type="hidden" name="approvalId" value={item.id} />
                      <Button
                        type="submit"
                        size="lg"
                        className="bg-emerald-600 text-white hover:bg-emerald-500"
                      >
                        <Check className="mr-1.5 h-4 w-4" /> Approve
                      </Button>
                    </form>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* History Section */}
      <section className="space-y-3">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          History
        </h2>

        <div className="overflow-hidden rounded-xl border border-border bg-card">
          {historyRows.length === 0 ? (
            <div className="p-8 text-center text-xs text-muted-foreground">
              No past approval decisions yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-border bg-neutral-900/40 text-xs font-medium text-muted-foreground">
                    <th className="px-4 py-3">Decision</th>
                    <th className="px-4 py-3">Tool</th>
                    <th className="px-4 py-3">Agent</th>
                    <th className="px-4 py-3">Decided By</th>
                    <th className="px-4 py-3">When</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {historyRows.map((row) => (
                    <tr
                      key={row.id}
                      className="transition-colors hover:bg-neutral-900/40"
                    >
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize ${
                            DECISION_BADGE[row.status] ??
                            "border-neutral-700 bg-neutral-900 text-neutral-300"
                          }`}
                        >
                          {row.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-foreground">
                        {row.toolName}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <Link
                          href={`/dashboard/runs/${row.runId}`}
                          className="text-neutral-300 hover:underline"
                        >
                          {row.agentName}
                        </Link>
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">
                        {row.status === "expired"
                          ? "System (expired)"
                          : row.deciderName || row.deciderEmail || "—"}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs text-muted-foreground">
                        {new Date(
                          row.decidedAt ?? row.createdAt
                        ).toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
