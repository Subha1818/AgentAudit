import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { approvals, events, incidents, policies, runs } from "@/db/schema";
import { authenticateApiKey } from "@/lib/api-auth";
import { evaluateRules, type DetectionEvent } from "@/lib/detection/rules";
import { evaluateGuard } from "@/lib/policy/evaluate";
import { redactSecrets } from "@/lib/redact";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const guardBodySchema = z.object({
  runId: z.string().uuid(),
  callId: z.string().uuid(),
  toolName: z.string().min(1),
  input: z.unknown().optional(),
  agentName: z.string().min(1).optional(),
});

export async function POST(request: Request) {
  try {
    const authResult = await authenticateApiKey(request);
    if (!authResult) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    let jsonBody: unknown;
    try {
      jsonBody = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }

    const parsed = guardBodySchema.safeParse(jsonBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const body = parsed.data;

    // Load or create run
    let [run] = await db
      .select()
      .from(runs)
      .where(eq(runs.id, body.runId))
      .limit(1);

    if (run && run.projectId !== authResult.projectId) {
      return NextResponse.json(
        { error: "Forbidden: run belongs to another project" },
        { status: 403 }
      );
    }

    if (!run) {
      await db
        .insert(runs)
        .values({
          id: body.runId,
          projectId: authResult.projectId,
          agentName: body.agentName ?? "agent",
          status: "running",
        })
        .onConflictDoNothing({ target: runs.id });

      [run] = await db
        .select()
        .from(runs)
        .where(eq(runs.id, body.runId))
        .limit(1);

      if (!run) {
        return NextResponse.json(
          { error: "Failed to initialize run" },
          { status: 500 }
        );
      }

      if (run.projectId !== authResult.projectId) {
        return NextResponse.json(
          { error: "Forbidden: run belongs to another project" },
          { status: 403 }
        );
      }
    }

    if (run.status === "killed") {
      return NextResponse.json({ decision: "killed" });
    }

    // Check if an approval for this callId already exists
    const [existingApproval] = await db
      .select()
      .from(approvals)
      .where(
        and(
          eq(approvals.runId, body.runId),
          eq(approvals.clientCallId, body.callId)
        )
      )
      .limit(1);

    if (existingApproval) {
      let currentStatus = existingApproval.status;
      if (
        currentStatus === "pending" &&
        existingApproval.expiresAt &&
        existingApproval.expiresAt.getTime() <= Date.now()
      ) {
        await db
          .update(approvals)
          .set({ status: "expired", decidedAt: new Date() })
          .where(
            and(
              eq(approvals.id, existingApproval.id),
              eq(approvals.status, "pending")
            )
          );
        currentStatus = "expired";
      }

      if (currentStatus === "approved") {
        return NextResponse.json({
          decision: "allow",
          approvalId: existingApproval.id,
        });
      }
      if (currentStatus === "denied" || currentStatus === "expired") {
        return NextResponse.json({
          decision: "block",
          reason:
            existingApproval.reason ??
            `Tool call ${body.toolName} was ${currentStatus}`,
          approvalId: existingApproval.id,
        });
      }
      return NextResponse.json({
        decision: "pending",
        approvalId: existingApproval.id,
        reason: existingApproval.reason,
        riskScore: existingApproval.riskScore,
      });
    }

    // Load project policies, run incidents, and run events to compute context flags
    const [projectPolicies, runIncidents, runEvents] = await Promise.all([
      db
        .select()
        .from(policies)
        .where(eq(policies.projectId, authResult.projectId)),
      db
        .select({
          type: incidents.type,
          title: incidents.title,
          details: incidents.details,
        })
        .from(incidents)
        .where(eq(incidents.runId, body.runId)),
      db
        .select()
        .from(events)
        .where(eq(events.runId, body.runId)),
    ]);

    let accessedSensitiveData = runIncidents.some(
      (i) => i.type === "sensitive_data_access"
    );
    let promptInjectionSeen = runIncidents.some(
      (i) => i.type === "prompt_injection"
    );
    let sensitiveTarget: string | undefined;

    // Also evaluate raw events in case detection hasn't run yet for the latest batch
    const detectionEvents: DetectionEvent[] = runEvents.map((e) => ({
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

    const { findings } = evaluateRules(detectionEvents);
    for (const f of findings) {
      if (f.type === "sensitive_data_access") {
        accessedSensitiveData = true;
        if (!sensitiveTarget) {
          const match = f.dedupeKey.match(/^sensitive_data_access:[^:]+:(.+)$/);
          if (match?.[1]) {
            sensitiveTarget = match[1];
          }
        }
      }
      if (f.type === "prompt_injection") {
        promptInjectionSeen = true;
      }
    }

    const evaluation = evaluateGuard({
      toolName: body.toolName,
      toolInput: body.input,
      policies: projectPolicies.map((p) => ({
        id: p.id,
        name: p.name,
        toolPattern: p.toolPattern,
        action: p.action,
        enabled: p.enabled,
      })),
      runFlags: {
        accessedSensitiveData,
        promptInjectionSeen,
        sensitiveTarget,
      },
    });

    if (evaluation.decision === "allow") {
      return NextResponse.json({
        decision: "allow",
        reason: evaluation.reason,
        riskScore: evaluation.riskScore,
      });
    }

    const redactedInput =
      body.input !== undefined ? redactSecrets(body.input) : null;

    if (evaluation.decision === "block") {
      await db
        .insert(events)
        .values({
          runId: body.runId,
          projectId: authResult.projectId,
          type: "tool_call",
          name: body.toolName,
          clientEventId: `guard-block-${body.callId}`,
          input: redactedInput,
          output: {
            status: "blocked",
            blocked: true,
            reason: evaluation.reason,
          },
          riskScore: 80,
          createdAt: new Date(),
        })
        .onConflictDoNothing({
          target: [events.runId, events.clientEventId],
        });

      if (run.riskScore < 80) {
        await db
          .update(runs)
          .set({ riskScore: 80 })
          .where(eq(runs.id, body.runId));
      }

      return NextResponse.json({
        decision: "block",
        reason: evaluation.reason,
        riskScore: 80,
      });
    }

    // require_approval -> upsert pending approval (expires in 10 minutes)
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
    await db
      .insert(approvals)
      .values({
        projectId: authResult.projectId,
        runId: body.runId,
        clientCallId: body.callId,
        toolName: body.toolName,
        toolInput: redactedInput,
        reason: evaluation.reason,
        riskScore: evaluation.riskScore,
        status: "pending",
        expiresAt,
      })
      .onConflictDoNothing({
        target: [approvals.runId, approvals.clientCallId],
      });

    const [approval] = await db
      .select()
      .from(approvals)
      .where(
        and(
          eq(approvals.runId, body.runId),
          eq(approvals.clientCallId, body.callId)
        )
      )
      .limit(1);

    if (!approval) {
      return NextResponse.json(
        { error: "Failed to create approval request" },
        { status: 500 }
      );
    }

    return NextResponse.json({
      decision: "pending",
      approvalId: approval.id,
      reason: approval.reason,
      riskScore: approval.riskScore,
    });
  } catch (error) {
    console.error("Guard error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
