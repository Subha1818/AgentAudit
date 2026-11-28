import { asc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { events, incidents, runs } from "@/db/schema";
import { DEFAULT_DETECTION_CONFIG } from "./config";
import { evaluateRules, type DetectionEvent } from "./rules";

export { DEFAULT_DETECTION_CONFIG } from "./config";
export { evaluateRules, type Finding, type DetectionEvent } from "./rules";

export async function evaluateRun(
  runId: string,
  projectId: string
): Promise<{
  runRiskScore: number;
  findingsCount: number;
  criticalIncidentIdsToInvestigate: string[];
}> {
  const runEvents = await db
    .select()
    .from(events)
    .where(eq(events.runId, runId))
    .orderBy(asc(events.createdAt), asc(events.id));

  if (runEvents.length === 0) {
    return {
      runRiskScore: 0,
      findingsCount: 0,
      criticalIncidentIdsToInvestigate: [],
    };
  }

  const normalized: DetectionEvent[] = runEvents.map((e) => ({
    id: e.id,
    type: e.type,
    name: e.name,
    input: e.input,
    output: e.output,
    durationMs: e.durationMs,
    tokensIn: e.tokensIn,
    tokensOut: e.tokensOut,
    costUsd: e.costUsd,
    createdAt: e.createdAt,
  }));

  const result = evaluateRules(normalized, DEFAULT_DETECTION_CONFIG);

  // Update per-event riskScore only where changed
  const updatePromises: Promise<unknown>[] = [];
  for (const evt of runEvents) {
    const nextScore = result.eventScores.get(evt.id) ?? 0;
    if (nextScore !== evt.riskScore) {
      updatePromises.push(
        db
          .update(events)
          .set({ riskScore: nextScore })
          .where(eq(events.id, evt.id))
      );
    }
  }

  // Update run.riskScore
  updatePromises.push(
    db
      .update(runs)
      .set({ riskScore: result.runRiskScore })
      .where(eq(runs.id, runId))
  );

  await Promise.all(updatePromises);

  const criticalIncidentIdsToInvestigate: string[] = [];

  // Upsert incidents: ON CONFLICT (runId, dedupeKey) DO UPDATE
  // Only raise severity (never lower), update evidence/details, never reopen a resolved incident
  for (const finding of result.findings) {
    const [upserted] = await db
      .insert(incidents)
      .values({
        projectId,
        runId,
        type: finding.type,
        severity: finding.severity,
        title: finding.title,
        details: {
          description: finding.description,
          riskScore: finding.riskScore,
        },
        status: "open",
        dedupeKey: finding.dedupeKey,
        evidence: finding.evidence,
      })
      .onConflictDoUpdate({
        target: [incidents.runId, incidents.dedupeKey],
        set: {
          title: finding.title,
          details: {
            description: finding.description,
            riskScore: finding.riskScore,
          },
          evidence: finding.evidence,
          severity: sql`CASE
            WHEN (CASE ${incidents.severity} WHEN 'low' THEN 1 WHEN 'medium' THEN 2 WHEN 'high' THEN 3 WHEN 'critical' THEN 4 ELSE 0 END)
               >= (CASE ${finding.severity} WHEN 'low' THEN 1 WHEN 'medium' THEN 2 WHEN 'high' THEN 3 WHEN 'critical' THEN 4 ELSE 0 END)
            THEN ${incidents.severity}
            ELSE ${finding.severity}
          END`,
        },
      })
      .returning({
        id: incidents.id,
        severity: incidents.severity,
        aiGeneratedAt: incidents.aiGeneratedAt,
      });

    if (upserted && upserted.severity === "critical" && !upserted.aiGeneratedAt) {
      criticalIncidentIdsToInvestigate.push(upserted.id);
    }
  }

  return {
    runRiskScore: result.runRiskScore,
    findingsCount: result.findings.length,
    criticalIncidentIdsToInvestigate,
  };
}
