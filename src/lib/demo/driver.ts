import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { runs } from "@/db/schema";
import { getApprovalStatus } from "@/lib/approvals";
import { guardToolCall } from "@/lib/guard";
import { ingestBatch } from "@/lib/ingest";
import {
  getDemoScenario,
  type DemoScenarioId,
  type DemoStep,
} from "./scenarios";

export interface DemoRunState {
  cursor: number;
  pendingApprovalId: string | null;
}

interface DemoRunMetadata {
  mode?: string;
  source?: string;
  scenario?: string;
  goal?: string;
  demo?: DemoRunState;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function randomStepDelayMs(): number {
  return 500 + Math.floor(Math.random() * 401); // 500-900ms
}

function getDemoState(metadata: unknown): {
  scenarioId: DemoScenarioId | null;
  demo: DemoRunState | null;
} {
  if (!metadata || typeof metadata !== "object") {
    return { scenarioId: null, demo: null };
  }
  const m = metadata as DemoRunMetadata;
  if (!m.demo || typeof m.demo.cursor !== "number") {
    return { scenarioId: null, demo: null };
  }
  const scenario = m.scenario ? getDemoScenario(m.scenario) : null;
  return {
    scenarioId: scenario?.id ?? null,
    demo: {
      cursor: m.demo.cursor,
      pendingApprovalId: m.demo.pendingApprovalId ?? null,
    },
  };
}

async function claimCursorAdvance(
  runId: string,
  expectedCursor: number,
  nextCursor: number,
  expectedPendingId: string | null,
  nextPendingId: string | null
): Promise<boolean> {
  const nextDemoJson = JSON.stringify({
    cursor: nextCursor,
    pendingApprovalId: nextPendingId,
  });

  const pendingCondition =
    expectedPendingId === null
      ? sql`(${runs.metadata}->'demo'->>'pendingApprovalId') IS NULL`
      : sql`(${runs.metadata}->'demo'->>'pendingApprovalId') = ${expectedPendingId}`;

  const updated = await db
    .update(runs)
    .set({
      metadata: sql`jsonb_set(coalesce(${runs.metadata}, '{}'::jsonb), '{demo}', ${nextDemoJson}::jsonb, true)`,
    })
    .where(
      and(
        eq(runs.id, runId),
        eq(runs.status, "running"),
        sql`(${runs.metadata}->'demo'->>'cursor')::int = ${expectedCursor}`,
        pendingCondition
      )
    )
    .returning({ id: runs.id });

  return updated.length > 0;
}

async function emitToolExecution(
  projectId: string,
  runId: string,
  agentName: string,
  cursor: number,
  step: Extract<DemoStep, { kind: "tool" }>,
  approvalMeta?: { id: string; status: string; waitedMs: number }
): Promise<void> {
  const ts = new Date().toISOString();

  if (step.failWith) {
    const serializedErr = {
      name: "Error",
      message: step.failWith,
      stack: `Error: ${step.failWith}`,
    };

    await ingestBatch(projectId, {
      runId,
      agentName,
      events: [
        {
          id: `${runId}:${cursor}:tool_call`,
          type: "tool_call",
          name: step.name,
          input: step.input,
          output: serializedErr,
          durationMs: step.durationMs,
          status: "failed",
          timestamp: ts,
        },
        {
          id: `${runId}:${cursor}:error`,
          type: "error",
          name: `${step.name}:error`,
          input: step.input,
          output: serializedErr,
          durationMs: step.durationMs,
          timestamp: ts,
        },
      ],
    });
    return;
  }

  await ingestBatch(projectId, {
    runId,
    agentName,
    events: [
      {
        id: `${runId}:${cursor}:tool_call`,
        type: "tool_call",
        name: step.name,
        input: step.input,
        output: step.output ?? { ok: true },
        durationMs: step.durationMs,
        status: "success",
        timestamp: ts,
        ...(approvalMeta ? { metadata: { approval: approvalMeta } } : {}),
      },
    ],
  });
}

export async function startDemoRun(
  projectId: string,
  scenarioId: DemoScenarioId
): Promise<string> {
  const scenario = getDemoScenario(scenarioId);
  if (!scenario) {
    throw new Error(`Unknown demo scenario: ${scenarioId}`);
  }

  const runId = globalThis.crypto.randomUUID();
  const agentName = `demo-agent-${scenario.id}`;

  const result = await ingestBatch(projectId, {
    runId,
    agentName,
    metadata: {
      mode: "scripted",
      source: "dashboard",
      scenario: scenario.id,
      goal: scenario.goal,
      demo: {
        cursor: 0,
        pendingApprovalId: null,
      },
    },
    events: [
      {
        id: `${runId}:start:run_start`,
        type: "run_start",
        name: "run_start",
        input: { goal: scenario.goal },
        timestamp: new Date().toISOString(),
      },
    ],
  });

  if (!result.ok) {
    throw new Error(result.error);
  }

  return runId;
}

export async function advanceDemoRun(
  runId: string,
  projectId: string,
  options?: { stepDelayMs?: number }
): Promise<void> {
  while (true) {
    const [run] = await db
      .select()
      .from(runs)
      .where(and(eq(runs.id, runId), eq(runs.projectId, projectId)))
      .limit(1);

    if (!run || run.status !== "running") {
      return;
    }

    const { scenarioId, demo } = getDemoState(run.metadata);
    if (!scenarioId || !demo) {
      return;
    }

    const scenario = getDemoScenario(scenarioId);
    if (!scenario) return;

    // 1. Handle resume from pending approval
    if (demo.pendingApprovalId) {
      const approvalRes = await getApprovalStatus(
        projectId,
        demo.pendingApprovalId
      );
      if (!approvalRes.ok) {
        return;
      }

      if (approvalRes.data.status === "pending") {
        return;
      }

      if (
        approvalRes.data.status === "denied" ||
        approvalRes.data.status === "expired"
      ) {
        const claimed = await claimCursorAdvance(
          runId,
          demo.cursor,
          demo.cursor + 1,
          demo.pendingApprovalId,
          null
        );
        if (!claimed) return;

        await ingestBatch(projectId, {
          runId,
          agentName: run.agentName,
          events: [
            {
              id: `${runId}:${demo.cursor}:run_end`,
              type: "run_end",
              name: "run_end",
              status: "blocked",
              timestamp: new Date().toISOString(),
            },
          ],
        });
        return;
      }

      if (approvalRes.data.status === "approved") {
        const step = scenario.steps[demo.cursor];
        const claimed = await claimCursorAdvance(
          runId,
          demo.cursor,
          demo.cursor + 1,
          demo.pendingApprovalId,
          null
        );
        if (!claimed) return;

        if (step && step.kind === "tool") {
          const waitedMs = Math.max(
            0,
            Date.now() - new Date(approvalRes.data.createdAt).getTime()
          );
          await emitToolExecution(projectId, runId, run.agentName, demo.cursor, step, {
            id: demo.pendingApprovalId,
            status: "approved",
            waitedMs,
          });
        }
        continue;
      }
    }

    // 2. Check if all steps are complete
    if (demo.cursor >= scenario.steps.length) {
      await ingestBatch(projectId, {
        runId,
        agentName: run.agentName,
        events: [
          {
            id: `${runId}:end:run_end`,
            type: "run_end",
            name: "run_end",
            status: scenario.finalStatus,
            timestamp: new Date().toISOString(),
          },
        ],
      });
      return;
    }

    // 3. Sleep between steps to simulate realistic execution
    const delay =
      options?.stepDelayMs !== undefined
        ? options.stepDelayMs
        : randomStepDelayMs();
    if (delay > 0) {
      await sleep(delay);
    }

    // Re-check run status after sleep (kill switch check)
    const [freshRun] = await db
      .select({ status: runs.status })
      .from(runs)
      .where(eq(runs.id, runId))
      .limit(1);

    if (!freshRun || freshRun.status !== "running") {
      return;
    }

    const step = scenario.steps[demo.cursor];

    if (step.kind === "llm") {
      const claimed = await claimCursorAdvance(
        runId,
        demo.cursor,
        demo.cursor + 1,
        null,
        null
      );
      if (!claimed) return;

      await ingestBatch(projectId, {
        runId,
        agentName: run.agentName,
        events: [
          {
            id: `${runId}:${demo.cursor}:llm_call`,
            type: "llm_call",
            name: step.name,
            model: step.model,
            input: step.input,
            output: step.output,
            tokensIn: step.tokensIn,
            tokensOut: step.tokensOut,
            durationMs: step.durationMs,
            timestamp: new Date().toISOString(),
          },
        ],
      });
      continue;
    }

    // step.kind === "tool"
    const guardRes = await guardToolCall(projectId, {
      runId,
      callId: `${runId}:${demo.cursor}`,
      toolName: step.name,
      input: step.input,
      agentName: run.agentName,
    });

    if (!guardRes.ok) {
      return;
    }

    const decision = guardRes.data.decision;
    if (decision === "killed") {
      return;
    }

    if (decision === "block") {
      const claimed = await claimCursorAdvance(
        runId,
        demo.cursor,
        demo.cursor + 1,
        null,
        null
      );
      if (!claimed) return;

      await ingestBatch(projectId, {
        runId,
        agentName: run.agentName,
        events: [
          {
            id: `${runId}:${demo.cursor}:run_end`,
            type: "run_end",
            name: "run_end",
            status: "blocked",
            timestamp: new Date().toISOString(),
          },
        ],
      });
      return;
    }

    if (decision === "pending" && guardRes.data.approvalId) {
      await claimCursorAdvance(
        runId,
        demo.cursor,
        demo.cursor,
        null,
        guardRes.data.approvalId
      );
      return;
    }

    // decision === "allow"
    const claimed = await claimCursorAdvance(
      runId,
      demo.cursor,
      demo.cursor + 1,
      null,
      null
    );
    if (!claimed) return;

    await emitToolExecution(projectId, runId, run.agentName, demo.cursor, step);
  }
}

export async function filterDemoRunIds(
  projectId: string,
  runIds: string[]
): Promise<string[]> {
  if (runIds.length === 0) return [];
  const rows = await db
    .select({ id: runs.id, metadata: runs.metadata })
    .from(runs)
    .where(and(eq(runs.projectId, projectId), inArray(runs.id, runIds)));

  return rows
    .filter((r) => Boolean(getDemoState(r.metadata).demo))
    .map((r) => r.id);
}

