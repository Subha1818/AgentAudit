"use server";

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { approvals, events, runs } from "@/db/schema";
import { advanceDemoRun } from "@/lib/demo/driver";
import { assertProjectOwner } from "@/lib/projects";

function scheduleDemoAdvance(runId: string, projectId: string) {
  try {
    after(async () => {
      try {
        await advanceDemoRun(runId, projectId);
      } catch (err) {
        console.error("Failed to advance demo run:", err);
      }
    });
  } catch {
    // Ignore outside Next.js request context (e.g. unit tests)
  }
}

export async function approveRequest(formData: FormData): Promise<void> {
  const approvalId = String(formData.get("approvalId") ?? "");
  if (!approvalId) return;

  const [target] = await db
    .select({ id: approvals.id, projectId: approvals.projectId })
    .from(approvals)
    .where(eq(approvals.id, approvalId))
    .limit(1);

  if (!target) {
    throw new Error("Approval not found");
  }

  const { userId } = await assertProjectOwner(target.projectId);

  const [updated] = await db
    .update(approvals)
    .set({
      status: "approved",
      decidedBy: userId,
      decidedAt: new Date(),
    })
    .where(
      and(
        eq(approvals.id, approvalId),
        eq(approvals.projectId, target.projectId),
        eq(approvals.status, "pending")
      )
    )
    .returning({ id: approvals.id, runId: approvals.runId });

  if (updated) {
    const [run] = await db
      .select({ metadata: runs.metadata })
      .from(runs)
      .where(eq(runs.id, updated.runId))
      .limit(1);

    if (
      run?.metadata &&
      typeof run.metadata === "object" &&
      "demo" in run.metadata
    ) {
      scheduleDemoAdvance(updated.runId, target.projectId);
    }
  }

  revalidatePath("/dashboard/approvals");
  revalidatePath("/dashboard", "layout");
}

export async function denyRequest(formData: FormData): Promise<void> {
  const approvalId = String(formData.get("approvalId") ?? "");
  if (!approvalId) return;

  const [target] = await db
    .select({ id: approvals.id, projectId: approvals.projectId })
    .from(approvals)
    .where(eq(approvals.id, approvalId))
    .limit(1);

  if (!target) {
    throw new Error("Approval not found");
  }

  const { userId } = await assertProjectOwner(target.projectId);

  const [updated] = await db
    .update(approvals)
    .set({
      status: "denied",
      decidedBy: userId,
      decidedAt: new Date(),
    })
    .where(
      and(
        eq(approvals.id, approvalId),
        eq(approvals.projectId, target.projectId),
        eq(approvals.status, "pending")
      )
    )
    .returning();

  if (updated) {
    const blockEventId = `guard-block-${updated.clientCallId ?? updated.id}`;
    await db
      .insert(events)
      .values({
        runId: updated.runId,
        projectId: target.projectId,
        type: "tool_call",
        name: updated.toolName,
        clientEventId: blockEventId,
        input: updated.toolInput,
        output: {
          status: "blocked",
          blocked: true,
          approvalId: updated.id,
          decision: "denied",
          reason: updated.reason ?? "Denied by human reviewer",
        },
        riskScore: updated.riskScore,
        createdAt: new Date(),
      })
      .onConflictDoNothing({
        target: [events.runId, events.clientEventId],
      });

    const [run] = await db
      .select({ metadata: runs.metadata })
      .from(runs)
      .where(eq(runs.id, updated.runId))
      .limit(1);

    if (
      run?.metadata &&
      typeof run.metadata === "object" &&
      "demo" in run.metadata
    ) {
      scheduleDemoAdvance(updated.runId, target.projectId);
    }
  }

  revalidatePath("/dashboard/approvals");
  revalidatePath("/dashboard", "layout");
}
