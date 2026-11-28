"use server";

import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { auth } from "@/auth";
import { db } from "@/db";
import { incidents, projects } from "@/db/schema";

async function setIncidentStatus(
  incidentId: string,
  nextStatus: "open" | "resolved"
) {
  const session = await auth();
  if (!session?.user?.id) {
    throw new Error("Unauthorized");
  }

  const userProjects = await db
    .select({ id: projects.id })
    .from(projects)
    .where(eq(projects.ownerId, session.user.id));

  const projectIds = userProjects.map((p) => p.id);
  if (projectIds.length === 0) {
    throw new Error("Project not found");
  }

  const [target] = await db
    .select({ id: incidents.id, projectId: incidents.projectId })
    .from(incidents)
    .where(eq(incidents.id, incidentId))
    .limit(1);

  if (!target || !projectIds.includes(target.projectId)) {
    throw new Error("Incident not found");
  }

  await db
    .update(incidents)
    .set({
      status: nextStatus,
      resolvedAt: nextStatus === "resolved" ? new Date() : null,
    })
    .where(
      and(
        eq(incidents.id, incidentId),
        eq(incidents.projectId, target.projectId)
      )
    );

  revalidatePath("/dashboard");
  revalidatePath("/dashboard/incidents");
  revalidatePath(`/dashboard/incidents/${incidentId}`);
}

export async function resolveIncident(incidentId: string) {
  await setIncidentStatus(incidentId, "resolved");
}

export async function reopenIncident(incidentId: string) {
  await setIncidentStatus(incidentId, "open");
}
