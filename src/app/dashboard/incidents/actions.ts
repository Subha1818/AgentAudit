"use server";

import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { incidents } from "@/db/schema";
import { investigateIncident } from "@/lib/investigator/investigate";
import { assertProjectOwner } from "@/lib/projects";

async function setIncidentStatus(
  incidentId: string,
  nextStatus: "open" | "resolved"
) {
  const [target] = await db
    .select({ id: incidents.id, projectId: incidents.projectId })
    .from(incidents)
    .where(eq(incidents.id, incidentId))
    .limit(1);

  if (!target) {
    throw new Error("Incident not found");
  }

  await assertProjectOwner(target.projectId);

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

export async function runIncidentInvestigation(incidentId: string) {
  const [target] = await db
    .select({ id: incidents.id, projectId: incidents.projectId })
    .from(incidents)
    .where(eq(incidents.id, incidentId))
    .limit(1);

  if (!target) {
    throw new Error("Incident not found");
  }

  await assertProjectOwner(target.projectId);
  await investigateIncident(incidentId, target.projectId);

  revalidatePath("/dashboard/incidents");
  revalidatePath(`/dashboard/incidents/${incidentId}`);
}
