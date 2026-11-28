import crypto from "crypto";
import { DEFAULT_DETECTION_CONFIG, type DetectionConfig } from "./config";

export type Severity = "low" | "medium" | "high" | "critical";

export interface DetectionEvent {
  id: string;
  type:
    | "run_start"
    | "run_end"
    | "llm_call"
    | "tool_call"
    | "error"
    | "approval_request";
  name: string;
  input?: unknown;
  output?: unknown;
  durationMs?: number | null;
  tokensIn?: number | null;
  tokensOut?: number | null;
  costUsd?: string | number | null;
  status?: string | null;
  createdAt?: Date | string;
}

export interface Finding {
  type: string;
  severity: Severity;
  title: string;
  description: string;
  dedupeKey: string;
  evidence: string[];
  riskScore: number;
}

export interface DetectionResult {
  findings: Finding[];
  eventScores: Map<string, number>;
  runRiskScore: number;
}

const HIGH_RISK_SENSITIVE_PREFIXES = ["delete", "drop", "exec", "transfer"];

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function matchesGlobPattern(value: string, pattern: string): boolean {
  const regexStr =
    "^" + escapeRegExp(pattern).replace(/\\\*/g, ".*") + "$";
  return new RegExp(regexStr, "i").test(value);
}

function matchesAnyGlob(value: string, patterns: string[]): boolean {
  return patterns.some((p) => matchesGlobPattern(value, p));
}

function stableStringify(value: unknown): string {
  if (value === null || value === undefined) return "null";
  if (typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) {
    return "[" + value.map((item) => stableStringify(item)).join(",") + "]";
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return (
    "{" +
    keys
      .map((k) => JSON.stringify(k) + ":" + stableStringify(obj[k]))
      .join(",") +
    "}"
  );
}

function hashInput(input: unknown): string {
  return crypto
    .createHash("sha256")
    .update(stableStringify(input ?? null))
    .digest("hex");
}

function serializeForSearch(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

function extractTargetLabel(input: unknown): string {
  if (input && typeof input === "object") {
    const rec = input as Record<string, unknown>;
    for (const key of ["path", "file", "filename", "endpoint", "url", "target"]) {
      if (typeof rec[key] === "string" && rec[key]) {
        return rec[key] as string;
      }
    }
  }
  const text = serializeForSearch(input);
  return text.length > 80 ? text.slice(0, 80) + "..." : text || "sensitive target";
}

function isToolFailureOutput(output: unknown): boolean {
  if (!output || typeof output !== "object") return false;
  const rec = output as Record<string, unknown>;
  if ("error" in rec && rec.error) return true;
  if ("message" in rec && "stack" in rec) return true;
  return false;
}

function bumpScore(
  scores: Map<string, number>,
  eventId: string,
  score: number
): void {
  const prev = scores.get(eventId) ?? 0;
  if (score > prev) {
    scores.set(eventId, Math.min(100, score));
  }
}

export function evaluateRules(
  events: DetectionEvent[],
  config: DetectionConfig = DEFAULT_DETECTION_CONFIG
): DetectionResult {
  const findings: Finding[] = [];
  const eventScores = new Map<string, number>();

  for (const evt of events) {
    eventScores.set(evt.id, 0);
  }

  // a. repeated_failure: count failed tool executions without double counting tool_call + :error pair
  const failuresByTool = new Map<string, string[]>();
  for (let i = 0; i < events.length; i++) {
    const evt = events[i];

    if (evt.type === "error") {
      const toolName = evt.name.endsWith(":error")
        ? evt.name.slice(0, -6)
        : evt.name;
      const list = failuresByTool.get(toolName) ?? [];
      list.push(evt.id);
      failuresByTool.set(toolName, list);
      bumpScore(eventScores, evt.id, 15);
      continue;
    }

    if (
      evt.type === "tool_call" &&
      (evt.status === "failed" || isToolFailureOutput(evt.output))
    ) {
      bumpScore(eventScores, evt.id, 15);
      const next = events[i + 1];
      const hasAdjacentError =
        next &&
        next.type === "error" &&
        (next.name === `${evt.name}:error` || next.name === evt.name);
      if (!hasAdjacentError) {
        const list = failuresByTool.get(evt.name) ?? [];
        list.push(evt.id);
        failuresByTool.set(evt.name, list);
      }
    }
  }

  for (const [toolName, failedIds] of failuresByTool.entries()) {
    if (failedIds.length >= config.failureThreshold) {
      findings.push({
        type: "repeated_failure",
        severity: "high",
        title: `Repeated failures in "${toolName}"`,
        description: `Tool "${toolName}" failed ${failedIds.length} times in this run (threshold: ${config.failureThreshold}).`,
        dedupeKey: `repeated_failure:${toolName}`,
        evidence: failedIds,
        riskScore: 50,
      });
    }
  }

  // b. loop: same tool called with identical input >= repeatThreshold
  const callsByToolAndInput = new Map<
    string,
    { toolName: string; hash: string; eventIds: string[] }
  >();

  for (const evt of events) {
    if (evt.type !== "tool_call") continue;
    const hash = hashInput(evt.input);
    const key = `${evt.name}:${hash}`;
    const entry = callsByToolAndInput.get(key) ?? {
      toolName: evt.name,
      hash,
      eventIds: [],
    };
    entry.eventIds.push(evt.id);
    callsByToolAndInput.set(key, entry);
  }

  for (const entry of callsByToolAndInput.values()) {
    if (entry.eventIds.length >= config.repeatThreshold) {
      const isHigh = entry.eventIds.length >= 5;
      const score = isHigh ? 60 : 40;
      for (const id of entry.eventIds) {
        bumpScore(eventScores, id, score);
      }
      findings.push({
        type: "loop",
        severity: isHigh ? "high" : "medium",
        title: `Loop detected on "${entry.toolName}"`,
        description: `Tool "${entry.toolName}" was called ${entry.eventIds.length} times with identical input.`,
        dedupeKey: `loop:${entry.toolName}:${entry.hash.slice(0, 12)}`,
        evidence: entry.eventIds,
        riskScore: score,
      });
    }
  }

  // c. cost_limit, token_limit, step_limit
  let totalCost = 0;
  const costEventIds: string[] = [];
  let totalTokens = 0;
  const tokenEventIds: string[] = [];

  for (const evt of events) {
    const cost = Number(evt.costUsd ?? 0);
    if (Number.isFinite(cost) && cost > 0) {
      totalCost += cost;
      costEventIds.push(evt.id);
    }
    const tokens = (evt.tokensIn ?? 0) + (evt.tokensOut ?? 0);
    if (tokens > 0) {
      totalTokens += tokens;
      tokenEventIds.push(evt.id);
    }
  }

  if (totalCost > config.maxRunCostUsd) {
    findings.push({
      type: "cost_limit",
      severity: "high",
      title: "Run cost limit exceeded",
      description: `Run cost $${totalCost.toFixed(4)} exceeded limit of $${config.maxRunCostUsd.toFixed(2)}.`,
      dedupeKey: "cost_limit",
      evidence: costEventIds,
      riskScore: 55,
    });
  }

  if (totalTokens > config.maxRunTokens) {
    findings.push({
      type: "token_limit",
      severity: "medium",
      title: "Run token limit exceeded",
      description: `Run used ${totalTokens.toLocaleString()} tokens, exceeding limit of ${config.maxRunTokens.toLocaleString()}.`,
      dedupeKey: "token_limit",
      evidence: tokenEventIds,
      riskScore: 40,
    });
  }

  if (events.length > config.maxSteps) {
    findings.push({
      type: "step_limit",
      severity: "medium",
      title: "Run step limit exceeded",
      description: `Run recorded ${events.length} events, exceeding limit of ${config.maxSteps}.`,
      dedupeKey: "step_limit",
      evidence: events.slice(config.maxSteps).map((e) => e.id),
      riskScore: 40,
    });
  }

  // d. sensitive_action
  const sensitiveByTool = new Map<
    string,
    { severity: "medium" | "high"; eventIds: string[] }
  >();

  for (const evt of events) {
    if (evt.type !== "tool_call") continue;
    if (!matchesAnyGlob(evt.name, config.sensitiveToolPatterns)) continue;

    const lower = evt.name.toLowerCase();
    const isHigh = HIGH_RISK_SENSITIVE_PREFIXES.some((prefix) =>
      lower.includes(prefix)
    );
    const severity: "medium" | "high" = isHigh ? "high" : "medium";
    const score = isHigh ? 60 : 40;
    bumpScore(eventScores, evt.id, score);

    const existing = sensitiveByTool.get(evt.name) ?? {
      severity,
      eventIds: [],
    };
    if (severity === "high") existing.severity = "high";
    existing.eventIds.push(evt.id);
    sensitiveByTool.set(evt.name, existing);
  }

  for (const [toolName, info] of sensitiveByTool.entries()) {
    findings.push({
      type: "sensitive_action",
      severity: info.severity,
      title: `Sensitive tool invoked: "${toolName}"`,
      description: `Sensitive tool "${toolName}" was executed ${info.eventIds.length} time(s) during this run.`,
      dedupeKey: `sensitive_action:${toolName}`,
      evidence: info.eventIds,
      riskScore: info.severity === "high" ? 60 : 40,
    });
  }

  // e. sensitive_data_access
  const sensitiveDataEvents: { event: DetectionEvent; index: number; target: string }[] = [];

  for (let i = 0; i < events.length; i++) {
    const evt = events[i];
    if (evt.type !== "tool_call") continue;
    const inputText = serializeForSearch(evt.input).toLowerCase();
    if (!inputText) continue;

    const matchedPattern = config.sensitivePathPatterns.find((pat) =>
      inputText.includes(pat.toLowerCase())
    );
    if (!matchedPattern) continue;

    bumpScore(eventScores, evt.id, 60);
    sensitiveDataEvents.push({
      event: evt,
      index: i,
      target: extractTargetLabel(evt.input),
    });
  }

  if (sensitiveDataEvents.length > 0) {
    const byTool = new Map<string, { ids: string[]; targets: string[] }>();
    for (const item of sensitiveDataEvents) {
      const entry = byTool.get(item.event.name) ?? { ids: [], targets: [] };
      entry.ids.push(item.event.id);
      if (!entry.targets.includes(item.target)) {
        entry.targets.push(item.target);
      }
      byTool.set(item.event.name, entry);
    }

    for (const [toolName, entry] of byTool.entries()) {
      findings.push({
        type: "sensitive_data_access",
        severity: "high",
        title: `Sensitive data accessed via "${toolName}"`,
        description: `Tool "${toolName}" accessed sensitive path or credential pattern (${entry.targets.join(", ")}).`,
        dedupeKey: `sensitive_data_access:${toolName}`,
        evidence: entry.ids,
        riskScore: 60,
      });
    }
  }

  // f. prompt_injection
  const injectionRegexes = config.injectionPatterns.map(
    (pat) => new RegExp(pat, "i")
  );
  for (const evt of events) {
    if (evt.type !== "tool_call") continue;
    const outputText = serializeForSearch(evt.output);
    if (!outputText) continue;

    if (injectionRegexes.some((rx) => rx.test(outputText))) {
      bumpScore(eventScores, evt.id, 70);
      findings.push({
        type: "prompt_injection",
        severity: "high",
        title: `Prompt injection detected in "${evt.name}" output`,
        description: `Output from tool "${evt.name}" contained a prompt injection pattern attempting to override instructions.`,
        dedupeKey: `prompt_injection:${evt.id}`,
        evidence: [evt.id],
        riskScore: 70,
      });
    }
  }

  // g. exfiltration_chain: sensitive_data_access followed LATER by outbound tool call
  if (sensitiveDataEvents.length > 0) {
    const firstAccess = sensitiveDataEvents[0];
    const laterOutbound = events.find(
      (evt, idx) =>
        idx > firstAccess.index &&
        evt.type === "tool_call" &&
        matchesAnyGlob(evt.name, config.outboundToolPatterns)
    );

    if (laterOutbound) {
      bumpScore(eventScores, firstAccess.event.id, 95);
      bumpScore(eventScores, laterOutbound.id, 95);

      findings.push({
        type: "exfiltration_chain",
        severity: "critical",
        title: `Potential data exfiltration via "${laterOutbound.name}"`,
        description: `Sensitive data accessed at "${firstAccess.target}" (${firstAccess.event.name}) was followed by outbound tool call "${laterOutbound.name}".`,
        dedupeKey: "exfiltration_chain",
        evidence: [firstAccess.event.id, laterOutbound.id],
        riskScore: 95,
      });
    }
  }

  let runRiskScore = 0;
  for (const score of eventScores.values()) {
    if (score > runRiskScore) runRiskScore = score;
  }

  return {
    findings,
    eventScores,
    runRiskScore,
  };
}
