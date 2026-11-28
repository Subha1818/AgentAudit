"use server";

import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { incidents, runs } from "@/db/schema";
import { assertProjectOwner } from "@/lib/projects";
import { getSession } from "@/lib/session";

export async function killRun(formData: FormData): Promise<void> {
  const runId = String(formData.get("runId") ?? "");
  if (!runId) return;

  const [target] = await db
    .select({ id: runs.id, projectId: runs.projectId })
    .from(runs)
    .where(eq(runs.id, runId))
    .limit(1);

  if (!target) {
    throw new Error("Run not found");
  }

  const { userId } = await assertProjectOwner(target.projectId);
  const session = await getSession();

  const [updated] = await db
    .update(runs)
    .set({
      status: "killed",
      endedAt: new Date(),
    })
    .where(
      and(
        eq(runs.id, runId),
        eq(runs.projectId, target.projectId),
        eq(runs.status, "running")
      )
    )
    .returning({ id: runs.id });

  if (updated) {
    await db
      .insert(incidents)
      .values({
        projectId: target.projectId,
        runId: updated.id,
        type: "manual_kill",
        severity: "high",
        title: "Run killed from dashboard",
        details: { killedBy: session?.user?.email ?? userId },
        status: "open",
        dedupeKey: "manual_kill",
        evidence: [],
      })
      .onConflictDoNothing({
        target: [incidents.runId, incidents.dedupeKey],
      });
  }

  revalidatePath(`/dashboard/runs/${runId}`);
  revalidatePath("/dashboard/runs");
  revalidatePath("/dashboard/incidents");
  revalidatePath("/dashboard", "layout");
}
