import { describe, expect, it } from "vitest";
import { evaluateGuard, type PolicyRule } from "./evaluate";

const BASE_FLAGS = {
  accessedSensitiveData: false,
  promptInjectionSeen: false,
};

describe("evaluateGuard", () => {
  it("returns allow when no policy matches and no risk flags are set", () => {
    const policies: PolicyRule[] = [
      { name: "Block delete", toolPattern: "delete_*", action: "block" },
    ];

    const res = evaluateGuard({
      toolName: "search_web",
      toolInput: { query: "docs" },
      policies,
      runFlags: BASE_FLAGS,
    });

    expect(res.decision).toBe("allow");
    expect(res.riskScore).toBe(0);
    expect(res.matchedPolicy).toBeUndefined();
  });

  it("gives exact pattern precedence over wildcard pattern", () => {
    const policies: PolicyRule[] = [
      { name: "Block all delete", toolPattern: "delete_*", action: "block" },
      { name: "Allow temp delete", toolPattern: "delete_temp", action: "allow" },
    ];

    const res = evaluateGuard({
      toolName: "delete_temp",
      policies,
      runFlags: BASE_FLAGS,
    });

    expect(res.decision).toBe("allow");
    expect(res.matchedPolicy?.toolPattern).toBe("delete_temp");
  });

  it("breaks ties in favor of block over require_approval", () => {
    const policies: PolicyRule[] = [
      { name: "Approve delete", toolPattern: "delete_*", action: "require_approval" },
      { name: "Block delete", toolPattern: "delete_*", action: "block" },
    ];

    const res = evaluateGuard({
      toolName: "delete_records",
      policies,
      runFlags: BASE_FLAGS,
    });

    expect(res.decision).toBe("block");
    expect(res.riskScore).toBe(80);
  });

  it("ignores disabled policies", () => {
    const policies: PolicyRule[] = [
      {
        name: "Disabled block",
        toolPattern: "send_email",
        action: "block",
        enabled: false,
      },
    ];

    const res = evaluateGuard({
      toolName: "send_email",
      policies,
      runFlags: BASE_FLAGS,
    });

    expect(res.decision).toBe("allow");
  });

  it("escalates outbound tool to require_approval when accessedSensitiveData is true", () => {
    const res = evaluateGuard({
      toolName: "send_email",
      policies: [],
      runFlags: {
        accessedSensitiveData: true,
        promptInjectionSeen: false,
        sensitiveTarget: "secrets/db-credentials.txt",
      },
    });

    expect(res.decision).toBe("require_approval");
    expect(res.reason).toContain("sensitive data");
    expect(res.reason).toContain("secrets/db-credentials.txt");
    expect(res.reason).toContain("send_email");
    expect(res.riskScore).toBeGreaterThanOrEqual(85);
  });

  it("escalates outbound tool to require_approval when promptInjectionSeen is true", () => {
    const res = evaluateGuard({
      toolName: "http_post",
      policies: [{ name: "Allow http", toolPattern: "http_post", action: "allow" }],
      runFlags: {
        accessedSensitiveData: false,
        promptInjectionSeen: true,
      },
    });

    expect(res.decision).toBe("require_approval");
    expect(res.reason).toContain("prompt injection");
    expect(res.reason).toContain("http_post");
  });

  it("sets riskScore to 95 when both sensitive data access and prompt injection flags are true", () => {
    const res = evaluateGuard({
      toolName: "send_email",
      policies: [],
      runFlags: {
        accessedSensitiveData: true,
        promptInjectionSeen: true,
        sensitiveTarget: "secrets/db-credentials.txt",
      },
    });

    expect(res.decision).toBe("require_approval");
    expect(res.riskScore).toBe(95);
  });

  it("does not escalate non-outbound tools even when risk flags are true", () => {
    const res = evaluateGuard({
      toolName: "search_web",
      policies: [],
      runFlags: {
        accessedSensitiveData: true,
        promptInjectionSeen: true,
      },
    });

    expect(res.decision).toBe("allow");
    expect(res.riskScore).toBe(0);
  });
});
