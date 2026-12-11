import { describe, expect, it } from "vitest";
import {
  clampPlaybackDelayMs,
  computeRunningTotalsAtStep,
  getWindowedIndices,
  isEventFlagged,
  type ReplayEventInput,
} from "./replay";

function makeEvt(
  overrides: Partial<ReplayEventInput> & { id: string }
): ReplayEventInput {
  return {
    type: "tool_call",
    name: "search_web",
    model: null,
    input: null,
    output: null,
    durationMs: 10,
    tokensIn: null,
    tokensOut: null,
    costUsd: "0",
    riskScore: 0,
    createdAt: "2026-12-10T10:00:00.000Z",
    ...overrides,
  };
}

describe("replay helpers", () => {
  it("clamps playback delays to 300ms-1500ms and scales by speed", () => {
    expect(
      clampPlaybackDelayMs("2026-12-10T10:00:00.000Z", "2026-12-10T10:00:00.050Z", 1)
    ).toBe(300);

    expect(
      clampPlaybackDelayMs("2026-12-10T10:00:00.000Z", "2026-12-10T10:00:00.900Z", 1)
    ).toBe(900);

    expect(
      clampPlaybackDelayMs("2026-12-10T10:00:00.000Z", "2026-12-10T10:01:00.000Z", 1)
    ).toBe(1500);

    expect(
      clampPlaybackDelayMs("2026-12-10T10:00:00.000Z", "2026-12-10T10:01:00.000Z", 2)
    ).toBe(750);
  });

  it("detects flagged steps when riskScore >= 60 or approval is present", () => {
    expect(isEventFlagged(makeEvt({ id: "1", riskScore: 0 }))).toBe(false);
    expect(isEventFlagged(makeEvt({ id: "2", riskScore: 60 }))).toBe(true);
    expect(
      isEventFlagged(
        makeEvt({
          id: "3",
          riskScore: 0,
          output: { metadata: { approval: { id: "a1", status: "approved", waitedMs: 500 } } },
        })
      )
    ).toBe(true);
    expect(
      isEventFlagged(
        makeEvt({
          id: "4",
          riskScore: 0,
          output: { blocked: true, decision: "denied", approvalId: "a2" },
        })
      )
    ).toBe(true);
  });

  it("computes cumulative running totals at any step", () => {
    const events: ReplayEventInput[] = [
      makeEvt({
        id: "1",
        type: "run_start",
        name: "run_start",
        createdAt: "2026-12-10T10:00:00.000Z",
      }),
      makeEvt({
        id: "2",
        type: "llm_call",
        name: "step_1",
        tokensIn: 200,
        tokensOut: 50,
        costUsd: "0.001500",
        createdAt: "2026-12-10T10:00:01.000Z",
      }),
      makeEvt({
        id: "3",
        type: "tool_call",
        name: "fetch_api",
        output: { name: "Error", message: "503", stack: "..." },
        createdAt: "2026-12-10T10:00:02.500Z",
      }),
      makeEvt({
        id: "4",
        type: "error",
        name: "fetch_api:error",
        createdAt: "2026-12-10T10:00:02.600Z",
      }),
    ];

    const t1 = computeRunningTotalsAtStep(events, 1);
    expect(t1.cumulativeTokens).toBe(250);
    expect(t1.cumulativeCostUsd).toBeCloseTo(0.0015, 6);
    expect(t1.elapsedMs).toBe(1000);
    expect(t1.toolCallsSoFar).toBe(0);
    expect(t1.failuresSoFar).toBe(0);

    const t3 = computeRunningTotalsAtStep(events, 3);
    expect(t3.elapsedMs).toBe(2600);
    expect(t3.toolCallsSoFar).toBe(1);
    expect(t3.failuresSoFar).toBe(2); // failed tool_call + error event
  });

  it("windows dots for very long runs (1000+ events)", () => {
    const win = getWindowedIndices(1200, 500, 60);
    expect(win.indices).toHaveLength(60);
    expect(win.start).toBe(470);
    expect(win.end).toBe(529);
    expect(win.indices).toContain(500);
  });
});
