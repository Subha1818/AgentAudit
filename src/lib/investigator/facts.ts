import { DEFAULT_DETECTION_CONFIG } from "@/lib/detection/config";
import { matchesToolPattern } from "@/lib/policy/evaluate";

export interface FactsEventInput {
  id: string;
  type: string;
  name: string;
  clientEventId?: string | null;
  status?: string | null;
  input?: unknown;
  output?: unknown;
}

export interface FactsApprovalInput {
  id: string;
  toolName: string;
  status: string;
  reason?: string | null;
  clientCallId?: string | null;
  decidedByName?: string | null;
  decidedByEmail?: string | null;
  decidedAt?: Date | string | null;
}

export interface ApprovalDecisionCall {
  step: number;
  tool: string;
  decidedBy?: string | null;
  decidedAt?: string | null;
}

export interface OutcomeFacts {
  runStatus: string;
  blockedCalls: Array<{ step: number; tool: string; reason: string }>;
  deniedApprovals: Array<{ step: number; tool: string }>;
  approvedSensitiveCalls: ApprovalDecisionCall[];
  executedOutboundCalls: ApprovalDecisionCall[];
  dataLeftSystem: boolean;
}

export type StepOutcomeLabel =
  | "executed"
  | "FAILED"
  | "BLOCKED (policy)"
  | "DENIED (human)"
  | "EXPIRED";

export interface EventOutcomeDetail {
  step: number;
  outcome: StepOutcomeLabel;
  approvalDecision?: string;
  reason?: string;
  decidedBy?: string | null;
  decidedAt?: string | null;
}

function asRecord(val: unknown): Record<string, unknown> | null {
  if (val && typeof val === "object" && !Array.isArray(val)) {
    return val as Record<string, unknown>;
  }
  return null;
}

function isOutboundTool(toolName: string): boolean {
  return DEFAULT_DETECTION_CONFIG.outboundToolPatterns.some((p) =>
    matchesToolPattern(toolName, p)
  );
}

export function classifyEventOutcomes(
  events: FactsEventInput[],
  approvals: FactsApprovalInput[]
): {
  byEventId: Map<string, EventOutcomeDetail>;
  matchedApprovalIds: Set<string>;
} {
  const byEventId = new Map<string, EventOutcomeDetail>();
  const matchedApprovalIds = new Set<string>();

  const approvalById = new Map<string, FactsApprovalInput>();
  const approvalByBlockEventId = new Map<string, FactsApprovalInput>();
  for (const appr of approvals) {
    approvalById.set(appr.id, appr);
    approvalByBlockEventId.set(
      `guard-block-${appr.clientCallId ?? appr.id}`,
      appr
    );
  }

  for (let i = 0; i < events.length; i++) {
    const evt = events[i];
    const step = i + 1;

    if (evt.type !== "tool_call") {
      byEventId.set(evt.id, { step, outcome: "executed" });
      continue;
    }

    const out = asRecord(evt.output);
    const meta = asRecord(out?.metadata);
    const metaApproval = asRecord(meta?.approval);

    const matchedApproval =
      (typeof metaApproval?.id === "string"
        ? approvalById.get(metaApproval.id)
        : undefined) ??
      (typeof out?.approvalId === "string"
        ? approvalById.get(out.approvalId)
        : undefined) ??
      (evt.clientEventId
        ? approvalByBlockEventId.get(evt.clientEventId)
        : undefined);

    if (matchedApproval) {
      matchedApprovalIds.add(matchedApproval.id);
    }

    const approvalDecision =
      matchedApproval?.status ??
      (typeof metaApproval?.status === "string"
        ? metaApproval.status
        : typeof out?.decision === "string"
          ? out.decision
          : undefined);

    const reason =
      (typeof out?.reason === "string" ? out.reason : undefined) ??
      matchedApproval?.reason ??
      undefined;

    const nextEvt = events[i + 1];
    const hasFollowingError =
      nextEvt?.type === "error" && nextEvt.name === `${evt.name}:error`;
    const isFailedOutput =
      evt.status === "failed" ||
      out?.status === "failed" ||
      (typeof out?.stack === "string" && typeof out?.message === "string") ||
      hasFollowingError;

    const isBlockedOutput =
      out?.blocked === true || out?.status === "blocked";

    let outcome: StepOutcomeLabel = "executed";
    if (approvalDecision === "denied") {
      outcome = "DENIED (human)";
    } else if (approvalDecision === "expired") {
      outcome = "EXPIRED";
    } else if (isBlockedOutput) {
      outcome = "BLOCKED (policy)";
    } else if (isFailedOutput) {
      outcome = "FAILED";
    }

    const decidedBy =
      matchedApproval?.decidedByName ||
      matchedApproval?.decidedByEmail ||
      null;
    const decidedAt = matchedApproval?.decidedAt
      ? new Date(matchedApproval.decidedAt).toISOString()
      : null;

    byEventId.set(evt.id, {
      step,
      outcome,
      ...(approvalDecision ? { approvalDecision } : {}),
      ...(reason ? { reason } : {}),
      decidedBy,
      decidedAt,
    });
  }

  return { byEventId, matchedApprovalIds };
}

export function computeOutcomeFacts(
  run: { status?: string | null } | null | undefined,
  events: FactsEventInput[],
  approvals: FactsApprovalInput[]
): OutcomeFacts {
  const { byEventId, matchedApprovalIds } = classifyEventOutcomes(
    events,
    approvals
  );

  const blockedCalls: OutcomeFacts["blockedCalls"] = [];
  const deniedApprovals: OutcomeFacts["deniedApprovals"] = [];
  const approvedSensitiveCalls: OutcomeFacts["approvedSensitiveCalls"] = [];
  const executedOutboundCalls: OutcomeFacts["executedOutboundCalls"] = [];

  for (let i = 0; i < events.length; i++) {
    const evt = events[i];
    if (evt.type !== "tool_call") continue;

    const detail = byEventId.get(evt.id);
    if (!detail) continue;

    if (
      detail.outcome === "BLOCKED (policy)" ||
      detail.outcome === "DENIED (human)" ||
      detail.outcome === "EXPIRED"
    ) {
      blockedCalls.push({
        step: detail.step,
        tool: evt.name,
        reason: detail.reason ?? detail.outcome,
      });
    }

    if (detail.outcome === "DENIED (human)") {
      deniedApprovals.push({ step: detail.step, tool: evt.name });
    }

    if (
      detail.outcome === "executed" &&
      detail.approvalDecision === "approved"
    ) {
      approvedSensitiveCalls.push({
        step: detail.step,
        tool: evt.name,
        decidedBy: detail.decidedBy ?? null,
        decidedAt: detail.decidedAt ?? null,
      });
    }

    if (detail.outcome === "executed" && isOutboundTool(evt.name)) {
      executedOutboundCalls.push({
        step: detail.step,
        tool: evt.name,
        ...(detail.approvalDecision === "approved"
          ? {
              decidedBy: detail.decidedBy ?? null,
              decidedAt: detail.decidedAt ?? null,
            }
          : {}),
      });
    }
  }

  // Include any denied approvals that didn't have a recorded guard-block event
  for (const appr of approvals) {
    if (!matchedApprovalIds.has(appr.id) && appr.status === "denied") {
      deniedApprovals.push({ step: 0, tool: appr.toolName });
      blockedCalls.push({
        step: 0,
        tool: appr.toolName,
        reason: appr.reason ?? "DENIED (human)",
      });
    }
  }

  return {
    runStatus: run?.status ?? "unknown",
    blockedCalls,
    deniedApprovals,
    approvedSensitiveCalls,
    executedOutboundCalls,
    dataLeftSystem: executedOutboundCalls.length > 0,
  };
}
