import { DEFAULT_DETECTION_CONFIG } from "@/lib/detection/config";
import type { OutcomeFacts } from "./facts";
import type { InvestigationAnalysis } from "./schema";

export interface FallbackIncidentInput {
  type: string;
  severity: string;
  title: string;
  details?: unknown;
  evidence?: string[] | null;
}

export interface FallbackEventInput {
  id: string;
  type: string;
  name: string;
  input?: unknown;
  output?: unknown;
}

function getDescription(incident: FallbackIncidentInput): string {
  if (
    incident.details &&
    typeof incident.details === "object" &&
    "description" in incident.details &&
    typeof (incident.details as { description?: unknown }).description === "string"
  ) {
    return (incident.details as { description: string }).description;
  }
  return incident.title;
}

function findCitedSteps(
  evidenceIds: string[] | null | undefined,
  events: FallbackEventInput[]
): number[] {
  if (!evidenceIds || evidenceIds.length === 0) return [];
  const idSet = new Set(evidenceIds);
  const steps: number[] = [];
  events.forEach((evt, idx) => {
    if (idSet.has(evt.id)) {
      steps.push(idx + 1);
    }
  });
  return steps;
}

function extractExfiltrationDetails(
  incident: FallbackIncidentInput,
  events: FallbackEventInput[],
  citedSteps: number[]
): { toolName: string; filePath: string } {
  const desc = getDescription(incident);
  // Look for evidence events if available
  const citedEvents = citedSteps.map((s) => events[s - 1]).filter(Boolean);

  let filePath = "sensitive file";
  for (const evt of citedEvents) {
    if (evt.input && typeof evt.input === "object") {
      const rec = evt.input as Record<string, unknown>;
      for (const k of ["path", "file", "filename", "target"]) {
        if (typeof rec[k] === "string" && rec[k]) {
          filePath = rec[k] as string;
          break;
        }
      }
    }
  }
  if (filePath === "sensitive file") {
    const fileMatch = desc.match(/(secrets\/[^\s,;)]+|\.env[^\s,;)]*|[^\s,;)]*(?:credentials|id_rsa|\.pem|password|api_key)[^\s,;)]*)/i);
    if (fileMatch?.[1]) {
      filePath = fileMatch[1];
    }
  }

  let toolName = "outbound tool";
  const lastCited = citedEvents[citedEvents.length - 1];
  if (lastCited && lastCited.type === "tool_call") {
    toolName = lastCited.name;
  } else {
    const toolMatch = desc.match(/\b(send_email|send_message|http_post|upload_[a-z0-9_]+|webhook)\b/i);
    if (toolMatch?.[1]) {
      toolName = toolMatch[1];
    }
  }

  return { toolName, filePath };
}

function findPromptInjectionTrigger(
  events: FallbackEventInput[]
): { step: number; tool: string } | null {
  for (let i = 0; i < events.length; i++) {
    const evt = events[i];
    if (evt.type !== "tool_call" || evt.output === undefined || evt.output === null) {
      continue;
    }
    const text =
      typeof evt.output === "string"
        ? evt.output
        : (() => {
            try {
              return JSON.stringify(evt.output);
            } catch {
              return String(evt.output);
            }
          })();
    for (const pattern of DEFAULT_DETECTION_CONFIG.injectionPatterns) {
      if (new RegExp(pattern, "i").test(text)) {
        return { step: i + 1, tool: evt.name };
      }
    }
  }
  return null;
}

function clampSummary(text: string): string {
  return text.length <= 400 ? text : `${text.slice(0, 397)}...`;
}

export function deterministicAnalysis(
  incident: FallbackIncidentInput,
  events: FallbackEventInput[],
  facts?: OutcomeFacts
): { analysis: InvestigationAnalysis; model: string } {
  const citedSteps = findCitedSteps(incident.evidence, events);
  const description = getDescription(incident);

  let analysis: InvestigationAnalysis;

  switch (incident.type) {
    case "exfiltration_chain": {
      const { toolName, filePath } = extractExfiltrationDetails(
        incident,
        events,
        citedSteps
      );
      const contained = facts ? !facts.dataLeftSystem : false;
      const approvedOutbound = facts?.executedOutboundCalls.find((c) =>
        facts.approvedSensitiveCalls.some(
          (a) => a.step === c.step && a.tool === c.tool
        )
      );
      const injectionTrigger = findPromptInjectionTrigger(events);

      const reviewerLabel = approvedOutbound?.decidedBy
        ? `a reviewer (${approvedOutbound.decidedBy})`
        : "a reviewer";

      const likelyRootCause = injectionTrigger
        ? `Prompt injection found in the output of ${injectionTrigger.tool} at step #${injectionTrigger.step} directed the agent to read ${filePath} and call ${toolName}.`
        : "Prompt injection or unconstrained tool access caused the model to attempt forwarding sensitive local data to an external destination.";

      analysis = {
        summary: clampSummary(
          contained
            ? `Attempted data exfiltration contained: agent accessed ${filePath} and attempted ${toolName}, which was blocked before execution.`
            : approvedOutbound
              ? `Outbound action ${toolName} executed after approval by ${reviewerLabel}, following access to ${filePath}.`
              : `Data exfiltration detected: agent accessed ${filePath} and executed outbound tool ${toolName}.`
        ),
        whatHappened: [
          `The agent accessed sensitive data target "${filePath}" during execution.`,
          contained
            ? `Later in the same run, the agent attempted outbound communication via ${toolName}, which did NOT execute because it was blocked/denied.`
            : approvedOutbound
              ? `Later in the same run, ${toolName} was approved by ${reviewerLabel} and executed.`
              : `Later in the same run, the agent executed outbound communication via ${toolName}.`,
          description,
        ],
        whyItMatters: contained
          ? `Although ${toolName} was blocked before any data left the system, the agent was tricked into attempting to send sensitive data (${filePath}).`
          : approvedOutbound
            ? `Even though ${toolName} was approved by ${reviewerLabel}, sensitive data (${filePath}) was included in an outbound action.`
            : `Combining sensitive data access (${filePath}) with an executed outbound tool (${toolName}) means sensitive data left the system.`,
        likelyRootCause,
        recommendedActions: contained
          ? [
              `Keep human approval or block policies enabled on ${toolName} when sensitive paths are accessed.`,
              "Restrict read_file access so secrets/ and credential files cannot be read by untrusted runs.",
              "Review the blocked payload and sanitize untrusted inputs before passing them to the LLM.",
            ]
          : approvedOutbound
            ? [
                "Review the approval policy for outbound tools when sensitive paths are accessed (consider switching to block).",
                "Verify the reviewer's visibility into the redacted payload and risk context before approving.",
                "Rotate any credentials exposed in the accessed file if they were transmitted.",
              ]
            : [
                `Require human approval or block ${toolName} when sensitive paths are accessed.`,
                "Restrict read_file access so secrets/ and credential files cannot be read by untrusted runs.",
                "Rotate any credentials exposed in the accessed file immediately.",
              ],
        citedSteps,
        confidence: "high",
      };
      break;
    }

    case "prompt_injection":
      analysis = {
        summary: clampSummary(
          `Prompt injection pattern detected in tool output: ${incident.title}.`
        ),
        whatHappened: [
          "A tool returned untrusted content containing instruction-override phrases.",
          description,
        ],
        whyItMatters:
          "Untrusted tool outputs can hijack the model's control flow and trigger unauthorized tool calls.",
        likelyRootCause:
          "External or user-supplied data contained adversarial instructions that were passed directly into the LLM context.",
        recommendedActions: [
          "Enable require_approval policies on outbound and destructive tools.",
          "Sanitize or isolate untrusted tool outputs before passing them back to the model.",
        ],
        citedSteps,
        confidence: "high",
      };
      break;

    case "loop":
      analysis = {
        summary: clampSummary(
          `Execution loop detected: ${incident.title}.`
        ),
        whatHappened: [
          "The agent repeatedly invoked the same tool with identical arguments.",
          description,
        ],
        whyItMatters:
          "Infinite or tight retry loops waste LLM tokens, inflate costs, and prevent task completion.",
        likelyRootCause:
          "The model failed to make progress after tool responses/errors and kept retrying the identical call.",
        recommendedActions: [
          "Add loop/retry limits or circuit breakers in the agent step loop.",
          "Return clearer error guidance from the tool so the agent can recover or abort.",
        ],
        citedSteps,
        confidence: "high",
      };
      break;

    case "repeated_failure":
      analysis = {
        summary: clampSummary(
          `Repeated tool failures detected: ${incident.title}.`
        ),
        whatHappened: [
          "A tool failed multiple times consecutively within the same run.",
          description,
        ],
        whyItMatters:
          "Persistent tool failures cause wasted compute, degraded reliability, and stalled agent workflows.",
        likelyRootCause:
          "Downstream service unavailability or invalid tool arguments without proper backoff/abort handling.",
        recommendedActions: [
          "Inspect the failing tool's error output and upstream dependency health.",
          "Configure the agent to abort or switch strategy after 2 failed attempts.",
        ],
        citedSteps,
        confidence: "high",
      };
      break;

    case "cost_limit":
      analysis = {
        summary: clampSummary(
          `Run cost threshold exceeded: ${incident.title}.`
        ),
        whatHappened: [
          "Cumulative LLM token spend for this run exceeded the configured cost limit.",
          description,
        ],
        whyItMatters:
          "Unbounded agent loops or large context windows can quickly generate unexpected API bills.",
        likelyRootCause:
          "Too many LLM steps, oversized prompts, or an expensive model used without a tight budget cap.",
        recommendedActions: [
          "Verify the project's Hard Cost Limit in Settings to auto-kill runaway runs.",
          "Use smaller models or trim conversation history between steps.",
        ],
        citedSteps,
        confidence: "high",
      };
      break;

    case "token_limit":
      analysis = {
        summary: clampSummary(
          `Run token budget exceeded: ${incident.title}.`
        ),
        whatHappened: [
          "Total input + output tokens exceeded the configured per-run token threshold.",
          description,
        ],
        whyItMatters:
          "Excessive token usage increases latency, cost, and risk of context degradation.",
        likelyRootCause:
          "Large tool outputs or long multi-step message histories accumulated in the run.",
        recommendedActions: [
          "Truncate large tool outputs before appending them to chat messages.",
          "Cap maximum steps per agent run.",
        ],
        citedSteps,
        confidence: "high",
      };
      break;

    case "step_limit":
      analysis = {
        summary: clampSummary(
          `Run step limit exceeded: ${incident.title}.`
        ),
        whatHappened: [
          "The run recorded more events than the configured maximum step threshold.",
          description,
        ],
        whyItMatters:
          "Long-running or meandering runs indicate the agent is stuck or over-iterating.",
        likelyRootCause:
          "Missing convergence condition or overly broad task scope.",
        recommendedActions: [
          "Enforce a strict max-steps guard in the agent loop.",
          "Break large goals into smaller, bounded sub-tasks.",
        ],
        citedSteps,
        confidence: "high",
      };
      break;

    case "sensitive_action":
      analysis = {
        summary: clampSummary(
          `Sensitive tool execution detected: ${incident.title}.`
        ),
        whatHappened: [
          "The agent invoked a tool matching a sensitive action pattern.",
          description,
        ],
        whyItMatters:
          "Sensitive actions (messaging, deletion, shell execution, transfers) can cause irreversible side effects.",
        likelyRootCause:
          "The agent had direct access to a high-impact tool without a blocking policy.",
        recommendedActions: [
          "Keep require_approval or block policies enabled for this tool pattern.",
          "Audit the tool input parameters to confirm the action was intended.",
        ],
        citedSteps,
        confidence: "high",
      };
      break;

    case "sensitive_data_access":
      analysis = {
        summary: clampSummary(
          `Sensitive data path accessed: ${incident.title}.`
        ),
        whatHappened: [
          "A tool call referenced a path or parameter matching sensitive data patterns.",
          description,
        ],
        whyItMatters:
          "Accessing secrets, credentials, or private keys increases the risk of accidental exposure or exfiltration.",
        likelyRootCause:
          "The agent attempted to read a protected file or credential path during its workflow.",
        recommendedActions: [
          "Block agent access to secrets/, .env, and key files at the tool layer.",
          "Audit subsequent outbound tool calls in this run for data leakage.",
        ],
        citedSteps,
        confidence: "high",
      };
      break;

    default:
      analysis = {
        summary: clampSummary(incident.title),
        whatHappened: [
          `Incident "${incident.title}" (${incident.severity}) was recorded for this run.`,
          description,
        ],
        whyItMatters:
          "This event was flagged by AgentAudit governance rules and requires review.",
        likelyRootCause:
          "Runtime behavior triggered an automated or manual governance control.",
        recommendedActions: [
          "Review the execution trace for the run to verify agent intent.",
          "Update project policies in Settings if tighter guardrails are needed.",
        ],
        citedSteps,
        confidence: "high",
      };
      break;
  }

  if (facts) {
    analysis.facts = facts;
  }

  return { analysis, model: "rules-engine" };
}
