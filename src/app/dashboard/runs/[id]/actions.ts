"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { incidents, runs } from "@/db/schema";
import { getProject, getSession } from "@/lib/session";

export async function killRun(formData: FormData): Promise<void> {
  const session = await getSession();
  if (!session?.user?.id) {
    redirect("/");
  }

  const runId = String(formData.get("runId") ?? "");
  if (!runId) return;

  const project = await getProject(session.user.id);

  const [updated] = await db
    .update(runs)
    .set({
      status: "killed",
      endedAt: new Date(),
    })
    .where(
      and(
        eq(runs.id, runId),
        eq(runs.projectId, project.id),
        eq(runs.status, "running")
      )
    )
    .returning({ id: runs.id });

  if (updated) {
    await db
      .insert(incidents)
      .values({
        projectId: project.id,
        runId: updated.id,
        type: "manual_kill",
        severity: "high",
        title: "Run killed from dashboard",
        details: { killedBy: session.user.email ?? session.user.id },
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
