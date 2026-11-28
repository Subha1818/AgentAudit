"use server";

import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { approvals, events } from "@/db/schema";
import { assertProjectOwner } from "@/lib/projects";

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

  await db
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
    );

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
  }

  revalidatePath("/dashboard/approvals");
  revalidatePath("/dashboard", "layout");
}
