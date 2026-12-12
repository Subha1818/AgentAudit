import { and, asc, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { events, incidents, runs } from "@/db/schema";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function getRunForProject(runId: string, projectId: string) {
  if (!UUID_REGEX.test(runId)) {
    return null;
  }

  const [run] = await db
    .select()
    .from(runs)
    .where(and(eq(runs.id, runId), eq(runs.projectId, projectId)))
    .limit(1);

  if (!run) {
    return null;
  }

  const [runEvents, runIncidents] = await Promise.all([
    db
      .select()
      .from(events)
      .where(and(eq(events.runId, run.id), eq(events.projectId, projectId)))
      .orderBy(asc(events.createdAt), asc(events.id)),
    db
      .select()
      .from(incidents)
      .where(and(eq(incidents.runId, run.id), eq(incidents.projectId, projectId)))
      .orderBy(desc(incidents.createdAt)),
  ]);

  return { run, events: runEvents, incidents: runIncidents };
}

export async function getIncidentForProject(
  incidentId: string,
  projectId: string
) {
  if (!UUID_REGEX.test(incidentId)) {
    return null;
  }

  const [incident] = await db
    .select()
    .from(incidents)
    .where(
      and(eq(incidents.id, incidentId), eq(incidents.projectId, projectId))
    )
    .limit(1);

  if (!incident) {
    return null;
  }

  const [[run], allRunEvents] = await Promise.all([
    db
      .select({ id: runs.id, agentName: runs.agentName, status: runs.status })
      .from(runs)
      .where(and(eq(runs.id, incident.runId), eq(runs.projectId, projectId)))
      .limit(1),
    db
      .select()
      .from(events)
      .where(
        and(eq(events.runId, incident.runId), eq(events.projectId, projectId))
      )
      .orderBy(asc(events.createdAt), asc(events.id)),
  ]);

  return { incident, run: run ?? null, allRunEvents };
}
