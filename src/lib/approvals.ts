import { cache } from "react";
import { and, eq, lt } from "drizzle-orm";
import { db } from "@/db";
import { approvals, events, runs } from "@/db/schema";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Marks any pending approvals for a project whose expiresAt has passed as expired.
 * Returns the runIds of any expired approvals so callers can resume demo runs if needed.
 * Wrapped in React cache() so layout and page only run this query once per request.
 */
export const expireStaleApprovals = cache(
  async (projectId: string): Promise<string[]> => {
    const expired = await db
      .update(approvals)
      .set({ status: "expired", decidedAt: new Date() })
      .where(
        and(
          eq(approvals.projectId, projectId),
          eq(approvals.status, "pending"),
          lt(approvals.expiresAt, new Date())
        )
      )
      .returning({ runId: approvals.runId });

    return Array.from(new Set(expired.map((r) => r.runId)));
  }
);

export type GetApprovalStatusResult =
  | {
      ok: true;
      status: 200;
      data: {
        status: "pending" | "approved" | "denied" | "expired";
        runStatus: string;
        reason: string | null;
        createdAt: Date;
      };
    }
  | {
      ok: false;
      status: 400 | 403 | 404;
      error: string;
    };

export async function getApprovalStatus(
  projectId: string,
  approvalId: string
): Promise<GetApprovalStatusResult> {
  if (!UUID_REGEX.test(approvalId)) {
    return { ok: false, status: 400, error: "Invalid approval ID" };
  }

  const [row] = await db
    .select({
      id: approvals.id,
      projectId: approvals.projectId,
      runId: approvals.runId,
      clientCallId: approvals.clientCallId,
      toolName: approvals.toolName,
      toolInput: approvals.toolInput,
      reason: approvals.reason,
      riskScore: approvals.riskScore,
      status: approvals.status,
      expiresAt: approvals.expiresAt,
      createdAt: approvals.createdAt,
      runStatus: runs.status,
    })
    .from(approvals)
    .innerJoin(runs, eq(approvals.runId, runs.id))
    .where(eq(approvals.id, approvalId))
    .limit(1);

  if (!row) {
    return { ok: false, status: 404, error: "Approval not found" };
  }

  if (row.projectId !== projectId) {
    return {
      ok: false,
      status: 403,
      error: "Forbidden: approval belongs to another project",
    };
  }

  let status = row.status;
  if (
    status === "pending" &&
    row.expiresAt &&
    row.expiresAt.getTime() <= Date.now()
  ) {
    await db
      .update(approvals)
      .set({ status: "expired", decidedAt: new Date() })
      .where(and(eq(approvals.id, row.id), eq(approvals.status, "pending")));
    status = "expired";
  }

  if (status === "denied" || status === "expired") {
    const blockEventId = `guard-block-${row.clientCallId ?? row.id}`;
    await db
      .insert(events)
      .values({
        runId: row.runId,
        projectId: row.projectId,
        type: "tool_call",
        name: row.toolName,
        clientEventId: blockEventId,
        input: row.toolInput,
        output: {
          status: "blocked",
          blocked: true,
          approvalId: row.id,
          decision: status,
          reason: row.reason ?? `Tool call ${status}`,
        },
        riskScore: row.riskScore,
        createdAt: new Date(),
      })
      .onConflictDoNothing({
        target: [events.runId, events.clientEventId],
      });
  }

  return {
    ok: true,
    status: 200,
    data: {
      status,
      runStatus: row.runStatus,
      reason: row.reason,
      createdAt: row.createdAt,
    },
  };
}
