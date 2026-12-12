import { beforeEach, describe, expect, it, vi } from "vitest";

let mockRateCount = 1;
let mockExistingEventsCount = 0;
let mockPendingApprovalsCount = 0;
const mockDeleteWhere = vi.fn(async () => []);
const mockInsertValues = vi.fn();

vi.mock("@/db", async () => {
  const schema = await import("@/db/schema");
  return {
    db: {
      select: () => ({
        from: (table: unknown) => ({
          where: () => {
            if (table === schema.events) {
              const p = Promise.resolve([{ count: mockExistingEventsCount }]);
              return Object.assign(p, {
                limit: async () => [],
              });
            }
            if (table === schema.approvals) {
              const p = Promise.resolve([{ count: mockPendingApprovalsCount }]);
              return Object.assign(p, {
                limit: async () => [],
              });
            }
            if (table === schema.runs) {
              return {
                limit: async () => [
                  {
                    id: "00000000-0000-4000-8000-000000000001",
                    projectId: "proj-1",
                    status: "running",
                    riskScore: 0,
                  },
                ],
              };
            }
            if (table === schema.policies) {
              return Promise.resolve([
                {
                  id: "pol-1",
                  name: "Require approval for send_email",
                  toolPattern: "send_email",
                  action: "require_approval",
                  enabled: true,
                },
              ]);
            }
            if (table === schema.incidents || table === schema.projects) {
              const p = Promise.resolve([]);
              return Object.assign(p, {
                limit: async () => [],
              });
            }
            return {
              limit: async () => [],
            };
          },
        }),
      }),
      insert: (table: unknown) => ({
        values: (vals: unknown) => {
          mockInsertValues(table, vals);
          return {
            onConflictDoUpdate: () => ({
              returning: async () => [{ count: mockRateCount }],
            }),
            onConflictDoNothing: () => ({
              returning: async () =>
                Array.isArray(vals)
                  ? vals.map((_, idx) => ({ id: `evt-${idx}` }))
                  : [{ id: "row-1" }],
            }),
          };
        },
      }),
      update: () => ({
        set: () => ({
          where: async () => [],
        }),
      }),
      delete: () => ({
        where: mockDeleteWhere,
      }),
    },
  };
});

vi.mock("@/lib/detection", () => ({
  evaluateRun: vi.fn(async () => ({ criticalIncidentIdsToInvestigate: [] })),
}));

vi.mock("@/lib/llm/client", () => ({
  isLlmConfigured: () => false,
}));

describe("Abuse limits", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRateCount = 1;
    mockExistingEventsCount = 0;
    mockPendingApprovalsCount = 0;
  });

  it("checkApiKeyRateLimit allows under limit and blocks over limit with retryAfterSec", async () => {
    const { checkApiKeyRateLimit } = await import("./rate-limit");
    const now = new Date("2026-12-12T10:00:45.000Z");

    mockRateCount = 300;
    const allowedRes = await checkApiKeyRateLimit("key-1", 300, now);
    expect(allowedRes).toEqual({ allowed: true, count: 300, retryAfterSec: 15 });
    expect(mockDeleteWhere).toHaveBeenCalledTimes(1);

    mockRateCount = 301;
    const blockedRes = await checkApiKeyRateLimit("key-1", 300, now);
    expect(blockedRes).toEqual({
      allowed: false,
      count: 301,
      retryAfterSec: 15,
    });
  });

  it("ingestBatch drops events beyond 5000 per run and reports dropped count", async () => {
    const { ingestBatch } = await import("./ingest");
    mockExistingEventsCount = 4998;

    const events = Array.from({ length: 5 }, (_, i) => ({
      id: `00000000-0000-4000-8000-00000000001${i}`,
      type: "tool_call" as const,
      name: `tool_${i}`,
    }));

    const res = await ingestBatch("proj-1", {
      runId: "00000000-0000-4000-8000-000000000001",
      agentName: "agent",
      events,
    });

    expect(res).toEqual({
      ok: true,
      status: 200,
      data: {
        accepted: 2,
        duplicates: 0,
        dropped: 3,
        runStatus: "running",
      },
    });
  });

  it("guardToolCall blocks when project pending approvals reach 20", async () => {
    const { guardToolCall } = await import("./guard");
    mockPendingApprovalsCount = 20;

    const res = await guardToolCall("proj-1", {
      runId: "00000000-0000-4000-8000-000000000001",
      callId: "00000000-0000-4000-8000-000000000099",
      toolName: "send_email",
      input: { to: "a@example.com" },
    });

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.decision).toBe("block");
      expect(res.data.reason).toMatch(/limit \(20\) reached/i);
    }
  });
});
