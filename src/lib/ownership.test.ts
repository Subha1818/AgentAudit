import { beforeEach, describe, expect, it, vi } from "vitest";

const OTHER_PROJECT_ID = "00000000-0000-0000-0000-000000000999";
const OWNED_PROJECT_ID = "00000000-0000-0000-0000-000000000111";

const mockGetSession = vi.fn();
const mockUpdate = vi.fn();
const mockDelete = vi.fn();
const mockInsert = vi.fn();

// Track which table is queried in select().from(table)
let nextTargetProjectId = OTHER_PROJECT_ID;
let ownerMatchRows: Array<{ id: string }> = [];

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

vi.mock("@/lib/session", () => ({
  getSession: () => mockGetSession(),
  getProject: vi.fn(),
}));

vi.mock("@/db", async () => {
  const schema = await import("@/db/schema");
  return {
    db: {
      select: () => ({
        from: (table: unknown) => {
          const whereFn = () => ({
            limit: async () => {
              if (table === schema.projects) {
                return ownerMatchRows;
              }
              return [{ id: "target-1", projectId: nextTargetProjectId }];
            },
          });
          return {
            where: whereFn,
            innerJoin: () => ({
              where: whereFn,
            }),
          };
        },
      }),
      update: (...args: unknown[]) => {
        mockUpdate(...args);
        return {
          set: () => ({
            where: () => ({
              returning: async () => [],
            }),
          }),
        };
      },
      delete: (...args: unknown[]) => {
        mockDelete(...args);
        return {
          where: async () => [],
        };
      },
      insert: (...args: unknown[]) => {
        mockInsert(...args);
        return {
          values: () => ({
            onConflictDoUpdate: async () => [],
            onConflictDoNothing: async () => [],
            returning: async () => [],
          }),
        };
      },
    },
  };
});

describe("Project ownership enforcement", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetSession.mockResolvedValue({ user: { id: "user-attacker" } });
    nextTargetProjectId = OTHER_PROJECT_ID;
    ownerMatchRows = []; // user-attacker owns 0 rows for OTHER_PROJECT_ID
  });

  it("assertProjectOwner rejects unauthenticated callers", async () => {
    mockGetSession.mockResolvedValue(null);
    const { assertProjectOwner } = await import("./projects");
    await expect(assertProjectOwner(OWNED_PROJECT_ID)).rejects.toThrow(
      /Unauthorized/i
    );
  });

  it("assertProjectOwner rejects users who do not own the project with Not found", async () => {
    const { assertProjectOwner } = await import("./projects");
    await expect(assertProjectOwner(OTHER_PROJECT_ID)).rejects.toThrow(
      /Not found/i
    );
  });

  it("assertProjectOwner succeeds for the project owner", async () => {
    ownerMatchRows = [{ id: OWNED_PROJECT_ID }];
    const { assertProjectOwner } = await import("./projects");
    const res = await assertProjectOwner(OWNED_PROJECT_ID);
    expect(res).toEqual({
      userId: "user-attacker",
      projectId: OWNED_PROJECT_ID,
    });
  });

  it("rejects approveRequest and denyRequest for non-owner", async () => {
    const { approveRequest, denyRequest } = await import(
      "@/app/dashboard/approvals/actions"
    );

    const fd = new FormData();
    fd.set("approvalId", "appr-1");

    await expect(approveRequest(fd)).rejects.toThrow(/Not found/i);
    await expect(denyRequest(fd)).rejects.toThrow(/Not found/i);
    expect(mockUpdate).not.toHaveBeenCalled();
  }, 15_000);

  it("rejects killRun for non-owner", async () => {
    const { killRun } = await import("@/app/dashboard/runs/[id]/actions");
    const fd = new FormData();
    fd.set("runId", "run-1");

    await expect(killRun(fd)).rejects.toThrow(/Not found/i);
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it("rejects resolveIncident, reopenIncident, and runIncidentInvestigation for non-owner", async () => {
    const { resolveIncident, reopenIncident, runIncidentInvestigation } =
      await import("@/app/dashboard/incidents/actions");

    await expect(resolveIncident("inc-1")).rejects.toThrow(/Not found/i);
    await expect(reopenIncident("inc-1")).rejects.toThrow(/Not found/i);
    await expect(runIncidentInvestigation("inc-1")).rejects.toThrow(
      /Not found/i
    );
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it("rejects policy create/update/toggle/delete, revokeApiKey, and updateHardCostLimit for non-owner", async () => {
    const {
      createPolicy,
      updatePolicyAction,
      togglePolicyEnabled,
      deletePolicy,
      revokeApiKey,
      updateHardCostLimit,
    } = await import("@/app/dashboard/settings/actions");

    const createFd = new FormData();
    createFd.set("projectId", OTHER_PROJECT_ID);
    createFd.set("name", "Malicious allow");
    createFd.set("toolPattern", "shell");
    createFd.set("action", "allow");
    await expect(createPolicy(createFd)).rejects.toThrow(/Not found/i);

    const updateFd = new FormData();
    updateFd.set("policyId", "pol-1");
    updateFd.set("action", "allow");
    await expect(updatePolicyAction(updateFd)).rejects.toThrow(/Not found/i);

    const toggleFd = new FormData();
    toggleFd.set("policyId", "pol-1");
    toggleFd.set("nextEnabled", "false");
    await expect(togglePolicyEnabled(toggleFd)).rejects.toThrow(/Not found/i);

    const deleteFd = new FormData();
    deleteFd.set("policyId", "pol-1");
    await expect(deletePolicy(deleteFd)).rejects.toThrow(/Not found/i);

    await expect(revokeApiKey("key-1")).rejects.toThrow(/Not found/i);

    const costFd = new FormData();
    costFd.set("projectId", OTHER_PROJECT_ID);
    costFd.set("hardCostLimitUsd", "9999");
    await expect(updateHardCostLimit(costFd)).rejects.toThrow(/Not found/i);

    expect(mockInsert).not.toHaveBeenCalled();
    expect(mockUpdate).not.toHaveBeenCalled();
    expect(mockDelete).not.toHaveBeenCalled();
  });

  it("getRunForProject and getIncidentForProject return null on invalid UUID", async () => {
    const { getRunForProject, getIncidentForProject } = await import(
      "./loaders"
    );
    expect(await getRunForProject("not-a-uuid", OWNED_PROJECT_ID)).toBeNull();
    expect(
      await getIncidentForProject("not-a-uuid", OWNED_PROJECT_ID)
    ).toBeNull();
  });

  it("ingestBatch, guardToolCall, and getApprovalStatus return 404 Not found for another project", async () => {
    const { ingestBatch } = await import("./ingest");
    const { guardToolCall } = await import("./guard");
    const { getApprovalStatus } = await import("./approvals");

    const validRunId = "00000000-0000-4000-8000-000000000001";
    const validCallId = "00000000-0000-4000-8000-000000000002";
    const validApprovalId = "00000000-0000-4000-8000-000000000003";

    const ingestRes = await ingestBatch(OWNED_PROJECT_ID, {
      runId: validRunId,
      agentName: "agent",
      events: [
        {
          id: validCallId,
          type: "run_start",
          name: "run_start",
        },
      ],
    });
    expect(ingestRes).toEqual({
      ok: false,
      status: 404,
      error: "Not found",
    });

    const guardRes = await guardToolCall(OWNED_PROJECT_ID, {
      runId: validRunId,
      callId: validCallId,
      toolName: "send_email",
      input: {},
    });
    expect(guardRes).toEqual({
      ok: false,
      status: 404,
      error: "Not found",
    });

    const approvalRes = await getApprovalStatus(
      OWNED_PROJECT_ID,
      validApprovalId
    );
    expect(approvalRes).toEqual({
      ok: false,
      status: 404,
      error: "Not found",
    });
  });
});
