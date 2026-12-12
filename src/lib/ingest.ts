import { after } from "next/server";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { events, incidents, projects, runs } from "@/db/schema";
import { evaluateRun } from "@/lib/detection";
import { investigateIncident } from "@/lib/investigator/investigate";
import { isLlmConfigured } from "@/lib/llm/client";
import { calculateCost } from "@/lib/pricing";
import { MAX_EVENTS_PER_RUN } from "@/lib/rate-limit";
import { redactSecrets } from "@/lib/redact";

export const isoTimestampSchema = z
  .string()
  .refine((val) => !Number.isNaN(Date.parse(val)), {
    message: "Invalid ISO timestamp",
  });

export const ingestEventSchema = z.object({
  id: z.string().min(1),
  type: z.enum(["run_start", "run_end", "llm_call", "tool_call", "error"]),
  name: z.string().min(1),
  input: z.unknown().optional(),
  output: z.unknown().optional(),
  durationMs: z.number().int().nonnegative().optional(),
  tokensIn: z.number().int().nonnegative().optional(),
  tokensOut: z.number().int().nonnegative().optional(),
  model: z.string().optional(),
  timestamp: isoTimestampSchema.optional(),
  status: z.enum(["success", "failed", "blocked"]).optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
});

export const ingestBodySchema = z.object({
  runId: z.string().uuid(),
  agentName: z.string().min(1),
  metadata: z.record(z.string(), z.unknown()).optional(),
  events: z.array(ingestEventSchema).max(100),
});

export type IngestBody = z.infer<typeof ingestBodySchema>;

export type IngestBatchResult =
  | {
      ok: true;
      status: 200;
      data: {
        accepted: number;
        duplicates: number;
        dropped: number;
        runStatus: string;
      };
    }
  | {
      ok: false;
      status: 404 | 500;
      error: string;
    };

export async function ingestBatch(
  projectId: string,
  body: IngestBody
): Promise<IngestBatchResult> {
  // Check existing run or create new one
  let [existingRun] = await db
    .select()
    .from(runs)
    .where(eq(runs.id, body.runId))
    .limit(1);

  if (existingRun && existingRun.projectId !== projectId) {
    return {
      ok: false,
      status: 404,
      error: "Not found",
    };
  }

  if (!existingRun) {
    const firstTimestamp = body.events[0]?.timestamp
      ? new Date(body.events[0].timestamp)
      : new Date();

    await db
      .insert(runs)
      .values({
        id: body.runId,
        projectId,
        agentName: body.agentName,
        status: "running",
        startedAt: firstTimestamp,
        metadata: body.metadata ? redactSecrets(body.metadata) : null,
      })
      .onConflictDoNothing({ target: runs.id });

    [existingRun] = await db
      .select()
      .from(runs)
      .where(eq(runs.id, body.runId))
      .limit(1);

    if (!existingRun) {
      return {
        ok: false,
        status: 500,
        error: "Failed to initialize run",
      };
    }

    if (existingRun.projectId !== projectId) {
      return {
        ok: false,
        status: 404,
        error: "Not found",
      };
    }
  }

  // Prepare events with redaction and server-calculated cost
  let accepted = 0;
  let duplicates = 0;
  let dropped = 0;

  if (body.events.length > 0) {
    const [countRow] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(events)
      .where(eq(events.runId, body.runId));

    const existingCount = countRow?.count ?? 0;
    const remaining = Math.max(0, MAX_EVENTS_PER_RUN - existingCount);
    const eventsToProcess = body.events.slice(0, remaining);
    dropped = body.events.length - eventsToProcess.length;

    if (eventsToProcess.length > 0) {
      const rowsToInsert = eventsToProcess.map((evt) => {
        const cost = calculateCost(evt.model, evt.tokensIn, evt.tokensOut);
        let mergedOutput: unknown = evt.output;
        if (evt.metadata) {
          if (
            evt.output !== null &&
            typeof evt.output === "object" &&
            !Array.isArray(evt.output)
          ) {
            mergedOutput = {
              ...(evt.output as Record<string, unknown>),
              metadata: evt.metadata,
            };
          } else {
            mergedOutput = {
              value: evt.output ?? null,
              metadata: evt.metadata,
            };
          }
        }

        return {
          runId: body.runId,
          projectId,
          type: evt.type,
          name: evt.name,
          model: evt.model ?? null,
          clientEventId: evt.id,
          input: evt.input !== undefined ? redactSecrets(evt.input) : null,
          output:
            mergedOutput !== undefined ? redactSecrets(mergedOutput) : null,
          durationMs: evt.durationMs ?? null,
          tokensIn: evt.tokensIn ?? null,
          tokensOut: evt.tokensOut ?? null,
          costUsd: cost.toFixed(6),
          riskScore: 0,
          createdAt: evt.timestamp ? new Date(evt.timestamp) : new Date(),
        };
      });

      const inserted = await db
        .insert(events)
        .values(rowsToInsert)
        .onConflictDoNothing({ target: [events.runId, events.clientEventId] })
        .returning({ id: events.id });

      accepted = inserted.length;
      duplicates = eventsToProcess.length - accepted;
    }
  }

  // Sum all events for the run to compute totals
  const [totals] = await db
    .select({
      totalTokens: sql<number>`coalesce(sum(coalesce(${events.tokensIn}, 0) + coalesce(${events.tokensOut}, 0)), 0)::int`,
      totalCostUsd: sql<string>`coalesce(sum(coalesce(${events.costUsd}, 0)), 0)::numeric(12,6)`,
    })
    .from(events)
    .where(eq(events.runId, body.runId));

  // Check for run_end event
  const runEndEvents = body.events.filter((e) => e.type === "run_end");
  const lastRunEnd = runEndEvents[runEndEvents.length - 1];

  let nextStatus = existingRun.status;
  let nextEndedAt = existingRun.endedAt;

  if (lastRunEnd) {
    nextEndedAt = lastRunEnd.timestamp
      ? new Date(lastRunEnd.timestamp)
      : new Date();
    if (
      existingRun.status !== "killed" &&
      existingRun.status !== "blocked"
    ) {
      nextStatus =
        lastRunEnd.status === "failed"
          ? "failed"
          : lastRunEnd.status === "blocked"
            ? "blocked"
            : "success";
    }
  }

  // Check project's hard cost limit
  const [projectRow] = await db
    .select({ hardCostLimitUsd: projects.hardCostLimitUsd })
    .from(projects)
    .where(eq(projects.id, projectId))
    .limit(1);

  const totalCostNum = Number(totals?.totalCostUsd ?? 0);
  const hardLimitNum =
    projectRow?.hardCostLimitUsd !== null &&
    projectRow?.hardCostLimitUsd !== undefined
      ? Number(projectRow.hardCostLimitUsd)
      : null;

  const costLimitExceeded =
    hardLimitNum !== null &&
    Number.isFinite(hardLimitNum) &&
    hardLimitNum >= 0 &&
    totalCostNum > hardLimitNum;

  if (costLimitExceeded) {
    nextStatus = "killed";
    nextEndedAt = nextEndedAt ?? new Date();
  }

  await db
    .update(runs)
    .set({
      totalTokens: totals?.totalTokens ?? 0,
      totalCostUsd: totals?.totalCostUsd ?? "0",
      status:
        nextStatus === "killed"
          ? "killed"
          : sql`CASE WHEN ${runs.status} IN ('killed', 'blocked') THEN ${runs.status} ELSE ${nextStatus} END`,
      endedAt: nextEndedAt,
    })
    .where(eq(runs.id, body.runId));

  if (costLimitExceeded) {
    await db
      .insert(incidents)
      .values({
        projectId,
        runId: body.runId,
        type: "cost_limit",
        severity: "critical",
        title: "Hard cost limit exceeded - run killed",
        details: {
          totalCostUsd: totalCostNum,
          hardCostLimitUsd: hardLimitNum,
        },
        status: "open",
        dedupeKey: "hard_cost_limit",
        evidence: [],
      })
      .onConflictDoNothing({
        target: [incidents.runId, incidents.dedupeKey],
      });
  }

  let criticalIdsToInvestigate: string[] = [];
  try {
    const evalResult = await evaluateRun(body.runId, projectId);
    criticalIdsToInvestigate = evalResult.criticalIncidentIdsToInvestigate;
  } catch (detectionError) {
    console.error("Detection evaluation failed:", detectionError);
  }

  if (
    criticalIdsToInvestigate.length > 0 &&
    process.env.INVESTIGATOR_AUTO === "true" &&
    isLlmConfigured()
  ) {
    try {
      after(async () => {
        for (const incidentId of criticalIdsToInvestigate) {
          try {
            await investigateIncident(incidentId, projectId);
          } catch (err) {
            console.error("Background incident investigation failed:", err);
          }
        }
      });
    } catch {
      // Ignore when called outside Next.js request context (e.g. CLI scripts)
    }
  }

  return {
    ok: true,
    status: 200,
    data: {
      accepted,
      duplicates,
      dropped,
      runStatus: nextStatus,
    },
  };
}
