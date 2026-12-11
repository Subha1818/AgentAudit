import { after, NextResponse } from "next/server";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { events, incidents, projects, runs } from "@/db/schema";
import { authenticateApiKey } from "@/lib/api-auth";
import { evaluateRun } from "@/lib/detection";
import { investigateIncident } from "@/lib/investigator/investigate";
import { isLlmConfigured } from "@/lib/llm/client";
import { calculateCost } from "@/lib/pricing";
import { redactSecrets } from "@/lib/redact";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 1024 * 1024; // 1 MB

const isoTimestampSchema = z
  .string()
  .refine((val) => !Number.isNaN(Date.parse(val)), {
    message: "Invalid ISO timestamp",
  });

const ingestEventSchema = z.object({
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

const ingestBodySchema = z.object({
  runId: z.string().uuid(),
  agentName: z.string().min(1),
  metadata: z.record(z.string(), z.unknown()).optional(),
  events: z.array(ingestEventSchema).max(100),
});

export async function POST(request: Request) {
  try {
    const contentLength = request.headers.get("content-length");
    if (contentLength && Number(contentLength) > MAX_BODY_BYTES) {
      return NextResponse.json(
        { error: "Payload too large (max 1 MB)" },
        { status: 413 }
      );
    }

    const authResult = await authenticateApiKey(request);
    if (!authResult) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const rawBody = await request.text();
    if (Buffer.byteLength(rawBody, "utf8") > MAX_BODY_BYTES) {
      return NextResponse.json(
        { error: "Payload too large (max 1 MB)" },
        { status: 413 }
      );
    }

    let jsonBody: unknown;
    try {
      jsonBody = JSON.parse(rawBody);
    } catch {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }

    const parsed = ingestBodySchema.safeParse(jsonBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const body = parsed.data;

    // Check existing run or create new one
    let [existingRun] = await db
      .select()
      .from(runs)
      .where(eq(runs.id, body.runId))
      .limit(1);

    if (existingRun && existingRun.projectId !== authResult.projectId) {
      return NextResponse.json(
        { error: "Forbidden: run belongs to another project" },
        { status: 403 }
      );
    }

    if (!existingRun) {
      const firstTimestamp = body.events[0]?.timestamp
        ? new Date(body.events[0].timestamp)
        : new Date();

      await db
        .insert(runs)
        .values({
          id: body.runId,
          projectId: authResult.projectId,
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
        return NextResponse.json(
          { error: "Failed to initialize run" },
          { status: 500 }
        );
      }

      if (existingRun.projectId !== authResult.projectId) {
        return NextResponse.json(
          { error: "Forbidden: run belongs to another project" },
          { status: 403 }
        );
      }
    }

    // Prepare events with redaction, server-calculated cost, and risk evaluation
    let accepted = 0;
    let duplicates = 0;

    if (body.events.length > 0) {
      const rowsToInsert = body.events.map((evt) => {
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
          projectId: authResult.projectId,
          type: evt.type,
          name: evt.name,
          model: evt.model ?? null,
          clientEventId: evt.id,
          input: evt.input !== undefined ? redactSecrets(evt.input) : null,
          output: mergedOutput !== undefined ? redactSecrets(mergedOutput) : null,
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
      duplicates = body.events.length - accepted;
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
      .where(eq(projects.id, authResult.projectId))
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
          projectId: authResult.projectId,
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
      const evalResult = await evaluateRun(body.runId, authResult.projectId);
      criticalIdsToInvestigate = evalResult.criticalIncidentIdsToInvestigate;
    } catch (detectionError) {
      console.error("Detection evaluation failed:", detectionError);
    }

    if (
      criticalIdsToInvestigate.length > 0 &&
      process.env.INVESTIGATOR_AUTO === "true" &&
      isLlmConfigured()
    ) {
      const projectId = authResult.projectId;
      after(async () => {
        for (const incidentId of criticalIdsToInvestigate) {
          try {
            await investigateIncident(incidentId, projectId);
          } catch (err) {
            console.error("Background incident investigation failed:", err);
          }
        }
      });
    }

    return NextResponse.json({
      accepted,
      duplicates,
      runStatus: nextStatus,
    });
  } catch (error) {
    console.error("Ingest error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
