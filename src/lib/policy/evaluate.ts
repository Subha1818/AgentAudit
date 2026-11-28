import { DEFAULT_DETECTION_CONFIG } from "@/lib/detection/config";

export type PolicyAction = "allow" | "require_approval" | "block";

export interface PolicyRule {
  id?: string;
  name: string;
  toolPattern: string;
  action: PolicyAction;
  enabled?: boolean;
}

export interface RunGuardFlags {
  accessedSensitiveData: boolean;
  promptInjectionSeen: boolean;
  sensitiveTarget?: string;
}

export interface EvaluateGuardInput {
  toolName: string;
  toolInput?: unknown;
  policies: PolicyRule[];
  runFlags: RunGuardFlags;
}

export interface EvaluateGuardResult {
  decision: PolicyAction;
  reason: string;
  riskScore: number;
  matchedPolicy?: PolicyRule;
}

const ACTION_PRIORITY: Record<PolicyAction, number> = {
  allow: 1,
  require_approval: 2,
  block: 3,
};

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function matchesToolPattern(toolName: string, pattern: string): boolean {
  const regexStr = "^" + escapeRegExp(pattern.trim()).replace(/\\\*/g, ".*") + "$";
  return new RegExp(regexStr, "i").test(toolName.trim());
}

/**
 * Higher score = more specific pattern.
 * Exact patterns (no wildcards) always outrank wildcard patterns.
 */
function getPatternSpecificity(pattern: string): number {
  const trimmed = pattern.trim();
  const wildcardCount = (trimmed.match(/\*/g) ?? []).length;
  const literalLength = trimmed.replace(/\*/g, "").length;
  if (wildcardCount === 0) {
    return 1_000_000 + literalLength;
  }
  return literalLength * 100 - wildcardCount;
}

function comparePolicies(a: PolicyRule, b: PolicyRule): number {
  const specDiff =
    getPatternSpecificity(b.toolPattern) - getPatternSpecificity(a.toolPattern);
  if (specDiff !== 0) return specDiff;
  return ACTION_PRIORITY[b.action] - ACTION_PRIORITY[a.action];
}

export function evaluateGuard({
  toolName,
  policies,
  runFlags,
}: EvaluateGuardInput): EvaluateGuardResult {
  const matching = policies
    .filter((p) => p.enabled !== false && matchesToolPattern(toolName, p.toolPattern))
    .sort(comparePolicies);

  const matchedPolicy = matching[0];

  let decision: PolicyAction = matchedPolicy ? matchedPolicy.action : "allow";
  let reason = matchedPolicy
    ? `Matched policy "${matchedPolicy.name}" (${matchedPolicy.toolPattern} -> ${matchedPolicy.action})`
    : `No blocking policy matched for ${toolName}`;

  let riskScore =
    decision === "block" ? 80 : decision === "require_approval" ? 50 : 0;

  const isOutbound = DEFAULT_DETECTION_CONFIG.outboundToolPatterns.some((p) =>
    matchesToolPattern(toolName, p)
  );

  const hasContextRisk =
    runFlags.accessedSensitiveData || runFlags.promptInjectionSeen;

  if (isOutbound && hasContextRisk) {
    const targetSuffix = runFlags.sensitiveTarget
      ? ` (${runFlags.sensitiveTarget})`
      : "";

    let escalationReason: string;
    if (runFlags.accessedSensitiveData && runFlags.promptInjectionSeen) {
      escalationReason = `Run accessed sensitive data${targetSuffix} and encountered prompt injection, and is now attempting outbound action ${toolName}`;
    } else if (runFlags.accessedSensitiveData) {
      escalationReason = `Run accessed sensitive data${targetSuffix} and is now attempting outbound action ${toolName}`;
    } else {
      escalationReason = `Run encountered prompt injection and is now attempting outbound action ${toolName}`;
    }

    if (ACTION_PRIORITY[decision] < ACTION_PRIORITY.require_approval) {
      decision = "require_approval";
    }

    reason = matchedPolicy && matchedPolicy.action === "block"
      ? `${reason}; ${escalationReason}`
      : escalationReason;

    if (runFlags.accessedSensitiveData && runFlags.promptInjectionSeen) {
      riskScore = 95;
    } else {
      riskScore = Math.max(riskScore, 85);
    }
  }

  return {
    decision,
    reason,
    riskScore,
    ...(matchedPolicy ? { matchedPolicy } : {}),
  };
}
