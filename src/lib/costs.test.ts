import { describe, expect, it } from "vitest";
import {
  aggregateSpendByAgent,
  aggregateSpendByModel,
  bucketSpendOverTime,
  computeCostSummary,
  parseCostRange,
  topExpensiveRuns,
} from "./costs";

describe("costs helpers", () => {
  it("parses valid ranges and defaults to 7d", () => {
    expect(parseCostRange("24h")).toBe("24h");
    expect(parseCostRange("7d")).toBe("7d");
    expect(parseCostRange("30d")).toBe("30d");
    expect(parseCostRange("all")).toBe("all");
    expect(parseCostRange("invalid")).toBe("7d");
    expect(parseCostRange(undefined)).toBe("7d");
  });

  it("computes total spend, average cost, and wasted spend including null costs", () => {
    const summary = computeCostSummary([
      {
        id: "r1",
        agentName: "a1",
        status: "success",
        startedAt: "2026-12-10T10:00:00Z",
        totalTokens: 1000,
        totalCostUsd: "0.030000",
      },
      {
        id: "r2",
        agentName: "a1",
        status: "failed",
        startedAt: "2026-12-10T11:00:00Z",
        totalTokens: 500,
        totalCostUsd: "0.010000",
      },
      {
        id: "r3",
        agentName: "a2",
        status: "killed",
        startedAt: "2026-12-10T12:00:00Z",
        totalTokens: 200,
        totalCostUsd: null,
      },
      {
        id: "r4",
        agentName: "a2",
        status: "blocked",
        startedAt: "2026-12-10T13:00:00Z",
        totalTokens: 300,
        totalCostUsd: undefined,
      },
    ]);

    expect(summary.totalRuns).toBe(4);
    expect(summary.totalTokens).toBe(2000);
    expect(summary.totalSpendUsd).toBeCloseTo(0.04, 6);
    expect(summary.avgCostPerRunUsd).toBeCloseTo(0.01, 6);
    expect(summary.wastedSpendUsd).toBeCloseTo(0.01, 6);
    expect(summary.wastedPct).toBeCloseTo(25, 2);
  });

  it("handles empty runs cleanly", () => {
    const summary = computeCostSummary([]);
    expect(summary).toEqual({
      totalSpendUsd: 0,
      totalTokens: 0,
      totalRuns: 0,
      avgCostPerRunUsd: 0,
      wastedSpendUsd: 0,
      wastedPct: 0,
    });

    expect(bucketSpendOverTime([], "all")).toEqual([]);
    expect(bucketSpendOverTime([], "7d")).toHaveLength(7);
    expect(bucketSpendOverTime([], "24h")).toHaveLength(24);
  });

  it("buckets spend over time in UTC day and hour buckets without timezone drift", () => {
    const now = new Date("2026-12-10T23:30:00.000Z");
    const runs = [
      {
        id: "r1",
        agentName: "a",
        status: "success",
        // Late UTC evening — must land on 2026-12-10 regardless of local TZ
        startedAt: "2026-12-10T23:15:00.000Z",
        totalTokens: 100,
        totalCostUsd: "0.05",
      },
      {
        id: "r2",
        agentName: "a",
        status: "success",
        startedAt: "2026-12-09T00:05:00.000Z",
        totalTokens: 100,
        totalCostUsd: "0.02",
      },
    ];

    const daily = bucketSpendOverTime(runs, "7d", now);
    expect(daily).toHaveLength(7);
    expect(daily.find((b) => b.key === "2026-12-10")?.spendUsd).toBeCloseTo(0.05, 6);
    expect(daily.find((b) => b.key === "2026-12-09")?.spendUsd).toBeCloseTo(0.02, 6);

    const hourly = bucketSpendOverTime(runs, "24h", now);
    expect(hourly).toHaveLength(24);
    expect(hourly.find((b) => b.key === "2026-12-10T23")?.spendUsd).toBeCloseTo(0.05, 6);
  });

  it("aggregates spend by agent and model and ranks top expensive runs", () => {
    const runs = [
      {
        id: "r1",
        agentName: "agent-a",
        status: "success",
        startedAt: "2026-12-10T10:00:00Z",
        totalTokens: 100,
        totalCostUsd: "0.001",
      },
      {
        id: "r2",
        agentName: "agent-b",
        status: "failed",
        startedAt: "2026-12-10T11:00:00Z",
        totalTokens: 500,
        totalCostUsd: "0.050",
      },
    ];
    const events = [
      { runId: "r1", type: "llm_call", model: "scripted-demo", tokensIn: 80, tokensOut: 20, costUsd: "0" },
      { runId: "r2", type: "llm_call", model: "gpt-4o", tokensIn: 400, tokensOut: 100, costUsd: "0.05" },
    ];

    const byAgent = aggregateSpendByAgent(runs);
    expect(byAgent[0].agentName).toBe("agent-b");

    const byModel = aggregateSpendByModel(events);
    expect(byModel[0].model).toBe("gpt-4o");
    expect(byModel[0].calls).toBe(1);

    const top = topExpensiveRuns(runs, events, 10);
    expect(top[0].id).toBe("r2");
    expect(top[0].models).toEqual(["gpt-4o"]);
  });
});
