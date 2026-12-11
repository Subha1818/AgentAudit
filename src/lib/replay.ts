export interface ReplayEventInput {
  id: string;
  type: string;
  name: string;
  model: string | null;
  input: unknown;
  output: unknown;
  durationMs: number | null;
  tokensIn: number | null;
  tokensOut: number | null;
  costUsd: string | number | null;
  riskScore: number;
  createdAt: Date | string;
}

export interface EventApprovalInfo {
  id?: string;
  status?: string;
  waitedMs?: number;
  decision?: string;
  reason?: string;
}

export interface RunningTotals {
  cumulativeTokens: number;
  cumulativeCostUsd: number;
  elapsedMs: number;
  toolCallsSoFar: number;
  failuresSoFar: number;
}

export const MIN_PLAYBACK_DELAY_MS = 300;
export const MAX_PLAYBACK_DELAY_MS = 1500;

function asRecord(val: unknown): Record<string, unknown> | null {
  if (val && typeof val === "object" && !Array.isArray(val)) {
    return val as Record<string, unknown>;
  }
  return null;
}

export function clampPlaybackDelayMs(
  prevTimestamp: Date | string,
  nextTimestamp: Date | string,
  speed: 1 | 2 | 4 = 1
): number {
  const prevMs = new Date(prevTimestamp).getTime();
  const nextMs = new Date(nextTimestamp).getTime();
  const rawGap =
    Number.isFinite(prevMs) && Number.isFinite(nextMs)
      ? Math.max(0, nextMs - prevMs)
      : MIN_PLAYBACK_DELAY_MS;
  const clamped = Math.min(
    MAX_PLAYBACK_DELAY_MS,
    Math.max(MIN_PLAYBACK_DELAY_MS, rawGap)
  );
  return Math.max(75, Math.round(clamped / speed));
}

export function extractEventApprovalInfo(
  evt: Pick<ReplayEventInput, "output">
): EventApprovalInfo | null {
  const out = asRecord(evt.output);
  if (!out) return null;

  const meta = asRecord(out.metadata);
  const metaApproval = asRecord(meta?.approval);
  if (metaApproval) {
    return {
      id: typeof metaApproval.id === "string" ? metaApproval.id : undefined,
      status:
        typeof metaApproval.status === "string"
          ? metaApproval.status
          : undefined,
      waitedMs:
        typeof metaApproval.waitedMs === "number"
          ? metaApproval.waitedMs
          : undefined,
      decision:
        typeof metaApproval.status === "string"
          ? metaApproval.status
          : undefined,
    };
  }

  if (
    typeof out.approvalId === "string" ||
    out.decision === "denied" ||
    out.decision === "expired"
  ) {
    return {
      id: typeof out.approvalId === "string" ? out.approvalId : undefined,
      decision: typeof out.decision === "string" ? out.decision : undefined,
      status: typeof out.status === "string" ? out.status : undefined,
      reason: typeof out.reason === "string" ? out.reason : undefined,
    };
  }

  return null;
}

export function isEventBlockedOrDenied(
  evt: Pick<ReplayEventInput, "output">
): boolean {
  const out = asRecord(evt.output);
  if (!out) return false;
  return (
    out.blocked === true ||
    out.status === "blocked" ||
    out.decision === "denied" ||
    out.decision === "expired"
  );
}

export function isEventFailed(
  evt: Pick<ReplayEventInput, "type" | "output">
): boolean {
  if (evt.type === "error") return true;
  const out = asRecord(evt.output);
  if (!out) return false;
  if (out.status === "failed") return true;
  if (typeof out.stack === "string" && typeof out.message === "string") {
    return true;
  }
  return false;
}

export function extractEventReason(
  evt: Pick<ReplayEventInput, "output">
): string | null {
  const out = asRecord(evt.output);
  if (!out) return null;
  if (typeof out.reason === "string" && out.reason) return out.reason;
  if (typeof out.message === "string" && out.message) return out.message;
  return null;
}

export function isEventFlagged(
  evt: Pick<ReplayEventInput, "riskScore" | "output">
): boolean {
  if (evt.riskScore >= 60) return true;
  return extractEventApprovalInfo(evt) !== null;
}

export function computeRunningTotalsAtStep(
  events: ReplayEventInput[],
  stepIndex: number
): RunningTotals {
  if (events.length === 0 || stepIndex < 0) {
    return {
      cumulativeTokens: 0,
      cumulativeCostUsd: 0,
      elapsedMs: 0,
      toolCallsSoFar: 0,
      failuresSoFar: 0,
    };
  }

  const end = Math.min(stepIndex, events.length - 1);
  const firstMs = new Date(events[0].createdAt).getTime();
  const currentMs = new Date(events[end].createdAt).getTime();
  const elapsedMs =
    Number.isFinite(firstMs) && Number.isFinite(currentMs)
      ? Math.max(0, currentMs - firstMs)
      : 0;

  let cumulativeTokens = 0;
  let cumulativeCostUsd = 0;
  let toolCallsSoFar = 0;
  let failuresSoFar = 0;

  for (let i = 0; i <= end; i++) {
    const evt = events[i];
    cumulativeTokens += (evt.tokensIn ?? 0) + (evt.tokensOut ?? 0);
    const cost = Number(evt.costUsd ?? 0);
    if (Number.isFinite(cost) && cost > 0) {
      cumulativeCostUsd += cost;
    }
    if (evt.type === "tool_call") {
      toolCallsSoFar += 1;
      if (isEventFailed(evt) || isEventBlockedOrDenied(evt)) {
        failuresSoFar += 1;
      }
    } else if (evt.type === "error") {
      failuresSoFar += 1;
    }
  }

  return {
    cumulativeTokens,
    cumulativeCostUsd,
    elapsedMs,
    toolCallsSoFar,
    failuresSoFar,
  };
}

export function getWindowedIndices(
  total: number,
  currentIndex: number,
  maxDots = 60
): { start: number; end: number; indices: number[] } {
  if (total <= 0) {
    return { start: 0, end: -1, indices: [] };
  }
  if (total <= maxDots) {
    return {
      start: 0,
      end: total - 1,
      indices: Array.from({ length: total }, (_, i) => i),
    };
  }

  const half = Math.floor(maxDots / 2);
  let start = Math.max(0, currentIndex - half);
  let end = start + maxDots - 1;
  if (end >= total) {
    end = total - 1;
    start = Math.max(0, end - maxDots + 1);
  }

  const indices: number[] = [];
  for (let i = start; i <= end; i++) {
    indices.push(i);
  }
  return { start, end, indices };
}
