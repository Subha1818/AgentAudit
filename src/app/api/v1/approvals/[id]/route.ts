import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { approvals, events, runs } from "@/db/schema";
import { authenticateApiKey } from "@/lib/api-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const authResult = await authenticateApiKey(request);
    if (!authResult) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await context.params;
    if (!UUID_REGEX.test(id)) {
      return NextResponse.json(
        { error: "Invalid approval ID" },
        { status: 400 }
      );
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
        runStatus: runs.status,
      })
      .from(approvals)
      .innerJoin(runs, eq(approvals.runId, runs.id))
      .where(eq(approvals.id, id))
      .limit(1);

    if (!row) {
      return NextResponse.json(
        { error: "Approval not found" },
        { status: 404 }
      );
    }

    if (row.projectId !== authResult.projectId) {
      return NextResponse.json(
        { error: "Forbidden: approval belongs to another project" },
        { status: 403 }
      );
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

    return NextResponse.json({
      status,
      runStatus: row.runStatus,
      reason: row.reason,
    });
  } catch (error) {
    console.error("Approval poll error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
