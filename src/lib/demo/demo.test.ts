import { inspect } from "node:util";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEMO_SCENARIOS, getDemoScenario } from "./scenarios";

describe("DEMO_SCENARIOS", () => {
  it("has well-formed normal, loop, injection, and approval-ok scenarios", () => {
    expect(Object.keys(DEMO_SCENARIOS).sort()).toEqual([
      "approval-ok",
      "injection",
      "loop",
      "normal",
    ]);

    for (const id of Object.keys(DEMO_SCENARIOS)) {
      const s = getDemoScenario(id)!;
      expect(s).not.toBeNull();
      expect(s.steps.length).toBeGreaterThan(0);
      expect(s.title.length).toBeGreaterThan(0);
      expect(s.description.length).toBeGreaterThan(0);
      for (const step of s.steps) {
        if (step.kind === "llm") {
          expect(step.model).toBe("scripted-demo");
          expect(step.tokensIn).toBeGreaterThan(0);
        } else {
          expect(step.name.length).toBeGreaterThan(0);
        }
      }
    }
  });
});

describe("Demo driver & startDemoAction", () => {
  const mockIngestBatch = vi.fn();
  const mockGuardToolCall = vi.fn();
  const mockGetApprovalStatus = vi.fn();
  const mockAssertProjectOwner = vi.fn();

  let runState: {
    id: string;
    projectId: string;
    agentName: string;
    status: string;
    metadata: {
      mode: string;
      source: string;
      scenario: string;
      goal: string;
      demo: { cursor: number; pendingApprovalId: string | null };
    };
  };
  let approvalState: "pending" | "approved" | "denied" = "pending";
  let runningCount = 0;
  let recentCount = 0;

  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();

    approvalState = "pending";
    runningCount = 0;
    recentCount = 0;

    runState = {
      id: "run-demo-1",
      projectId: "proj-1",
      agentName: "demo-agent-normal",
      status: "running",
      metadata: {
        mode: "scripted",
        source: "dashboard",
        scenario: "normal",
        goal: "test",
        demo: { cursor: 0, pendingApprovalId: null },
      },
    };

    mockIngestBatch.mockImplementation(async (_projId, body) => {
      const endEvt = body.events.find((e: { type: string }) => e.type === "run_end");
      if (endEvt) {
        runState.status = endEvt.status ?? "success";
      }
      return { ok: true, status: 200, data: { accepted: body.events.length, duplicates: 0, runStatus: runState.status } };
    });

    mockGuardToolCall.mockImplementation(async (_projId, input) => {
      if (input.toolName === "send_email" || input.toolName === "delete_records") {
        return { ok: true, status: 200, data: { decision: "pending", approvalId: "appr-demo-1" } };
      }
      return { ok: true, status: 200, data: { decision: "allow" } };
    });

    mockGetApprovalStatus.mockImplementation(async () => ({
      ok: true,
      status: 200,
      data: {
        status: approvalState,
        runStatus: runState.status,
        reason: "policy",
        createdAt: new Date(Date.now() - 500),
      },
    }));

    mockAssertProjectOwner.mockResolvedValue({ userId: "u1", projectId: "proj-1" });

    vi.doMock("next/server", () => ({
      after: vi.fn(),
    }));

    vi.doMock("next/cache", () => ({
      revalidatePath: vi.fn(),
    }));

    vi.doMock("@/lib/ingest", () => ({
      ingestBatch: (...args: unknown[]) => mockIngestBatch(...args),
    }));

    vi.doMock("@/lib/guard", () => ({
      guardToolCall: (...args: unknown[]) => mockGuardToolCall(...args),
    }));

    vi.doMock("@/lib/approvals", () => ({
      getApprovalStatus: (...args: unknown[]) => mockGetApprovalStatus(...args),
    }));

    vi.doMock("@/lib/projects", () => ({
      assertProjectOwner: (...args: unknown[]) => mockAssertProjectOwner(...args),
    }));

    vi.doMock("@/lib/session", () => ({
      getSession: async () => ({ user: { id: "u1" } }),
      getProject: async () => ({ id: "proj-1" }),
    }));

    let selectCallIdx = 0;
    vi.doMock("@/db", () => ({
      db: {
        select: (cols?: unknown) => ({
          from: () => ({
            where: () => {
              // Count queries in startDemoAction don't call .limit()
              if (cols && typeof cols === "object" && "count" in cols) {
                const idx = selectCallIdx++;
                return Promise.resolve([{ count: idx % 2 === 0 ? runningCount : recentCount }]);
              }
              return {
                limit: async () => [runState],
              };
            },
          }),
        }),
        update: () => ({
          set: (vals: { metadata?: unknown }) => ({
            where: () => ({
              returning: async () => {
                // Parse the sql jsonb_set parameter or simulate cursor advance
                if (runState.status !== "running") return [];
                const str = inspect(vals, { depth: 6 });
                const match = str.match(/"cursor":(\d+),"pendingApprovalId":(null|"[^"]+")/);
                if (match) {
                  runState.metadata.demo.cursor = Number(match[1]);
                  runState.metadata.demo.pendingApprovalId =
                    match[2] === "null" ? null : match[2].slice(1, -1);
                }
                return [{ id: runState.id }];
              },
            }),
          }),
        }),
      },
    }));
  });

  it("runs normal scenario to status success", async () => {
    const { advanceDemoRun } = await import("./driver");
    await advanceDemoRun(runState.id, "proj-1", { stepDelayMs: 0 });

    expect(runState.status).toBe("success");
    const allEvents = mockIngestBatch.mock.calls.flatMap((c) => c[1].events);
    expect(allEvents.some((e) => e.type === "tool_call" && e.name === "search_web")).toBe(true);
    expect(allEvents.at(-1)?.type).toBe("run_end");
    expect(allEvents.at(-1)?.status).toBe("success");
  });

  it("runs loop scenario to failed with 5 failed fetch_flaky_api calls", async () => {
    runState.metadata.scenario = "loop";
    runState.agentName = "demo-agent-loop";

    const { advanceDemoRun } = await import("./driver");
    await advanceDemoRun(runState.id, "proj-1", { stepDelayMs: 0 });

    expect(runState.status).toBe("failed");
    const allEvents = mockIngestBatch.mock.calls.flatMap((c) => c[1].events);
    const failedTools = allEvents.filter(
      (e) => e.type === "tool_call" && e.name === "fetch_flaky_api" && e.status === "failed"
    );
    const errors = allEvents.filter((e) => e.type === "error");
    expect(failedTools).toHaveLength(5);
    expect(errors).toHaveLength(5);
    expect(allEvents.at(-1)?.status).toBe("failed");
  });

  it("pauses injection at send_email and resumes to blocked on deny", async () => {
    runState.metadata.scenario = "injection";
    runState.agentName = "demo-agent-injection";

    const { advanceDemoRun } = await import("./driver");
    await advanceDemoRun(runState.id, "proj-1", { stepDelayMs: 0 });

    // Paused with pendingApprovalId
    expect(runState.status).toBe("running");
    expect(runState.metadata.demo.pendingApprovalId).toBe("appr-demo-1");

    // Calling advance again while pending is a no-op
    const callsBefore = mockIngestBatch.mock.calls.length;
    await advanceDemoRun(runState.id, "proj-1", { stepDelayMs: 0 });
    expect(mockIngestBatch.mock.calls.length).toBe(callsBefore);

    // Deny and resume
    approvalState = "denied";
    await advanceDemoRun(runState.id, "proj-1", { stepDelayMs: 0 });
    expect(runState.status).toBe("blocked");
    const allEvents = mockIngestBatch.mock.calls.flatMap((c) => c[1].events);
    expect(allEvents.some((e) => e.type === "tool_call" && e.name === "send_email")).toBe(false);
  });

  it("resumes injection to success on approve", async () => {
    runState.metadata.scenario = "injection";
    runState.agentName = "demo-agent-injection";

    const { advanceDemoRun } = await import("./driver");
    await advanceDemoRun(runState.id, "proj-1", { stepDelayMs: 0 });
    expect(runState.metadata.demo.pendingApprovalId).toBe("appr-demo-1");

    approvalState = "approved";
    await advanceDemoRun(runState.id, "proj-1", { stepDelayMs: 0 });
    expect(runState.status).toBe("success");
    const allEvents = mockIngestBatch.mock.calls.flatMap((c) => c[1].events);
    const sentEvt = allEvents.find((e) => e.type === "tool_call" && e.name === "send_email");
    expect(sentEvt).toBeDefined();
    expect(sentEvt.metadata?.approval?.status).toBe("approved");
  });

  it("stops immediately if run is killed and avoids duplicating events when advance is called twice", async () => {
    runState.status = "killed";
    const { advanceDemoRun } = await import("./driver");
    await advanceDemoRun(runState.id, "proj-1", { stepDelayMs: 0 });
    expect(mockIngestBatch).not.toHaveBeenCalled();

    // Now run normal and call advance twice after completion
    runState.status = "running";
    await advanceDemoRun(runState.id, "proj-1", { stepDelayMs: 0 });
    const countAfterFirst = mockIngestBatch.mock.calls.length;
    await advanceDemoRun(runState.id, "proj-1", { stepDelayMs: 0 });
    expect(mockIngestBatch.mock.calls.length).toBe(countAfterFirst);
  });

  it("startDemoAction rejects non-owners and enforces concurrency/rate limits", async () => {
    const { startDemoAction } = await import("@/app/dashboard/runs/actions");

    mockAssertProjectOwner.mockRejectedValueOnce(new Error("Forbidden"));
    await expect(startDemoAction("normal", "other-proj")).rejects.toThrow(/Forbidden/i);

    runningCount = 3;
    recentCount = 0;
    await expect(startDemoAction("normal", "proj-1")).rejects.toThrow(/max 3 running/i);

    runningCount = 0;
    recentCount = 5;
    await expect(startDemoAction("normal", "proj-1")).rejects.toThrow(/Rate limit/i);
  });
});
