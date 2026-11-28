"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { approvals, events } from "@/db/schema";
import { getProject, getSession } from "@/lib/session";

export async function approveRequest(formData: FormData): Promise<void> {
  const session = await getSession();
  if (!session?.user?.id) {
    redirect("/");
  }

  const approvalId = String(formData.get("approvalId") ?? "");
  if (!approvalId) return;

  const project = await getProject(session.user.id);

  await db
    .update(approvals)
    .set({
      status: "approved",
      decidedBy: session.user.id,
      decidedAt: new Date(),
    })
    .where(
      and(
        eq(approvals.id, approvalId),
        eq(approvals.projectId, project.id),
        eq(approvals.status, "pending")
      )
    );

  revalidatePath("/dashboard/approvals");
  revalidatePath("/dashboard", "layout");
}

export async function denyRequest(formData: FormData): Promise<void> {
  const session = await getSession();
  if (!session?.user?.id) {
    redirect("/");
  }

  const approvalId = String(formData.get("approvalId") ?? "");
  if (!approvalId) return;

  const project = await getProject(session.user.id);

  const [updated] = await db
    .update(approvals)
    .set({
      status: "denied",
      decidedBy: session.user.id,
      decidedAt: new Date(),
    })
    .where(
      and(
        eq(approvals.id, approvalId),
        eq(approvals.projectId, project.id),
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
        projectId: project.id,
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
