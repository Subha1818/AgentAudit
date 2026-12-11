import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { approvals, events, incidents, runs, users } from "@/db/schema";
import {
  chatJson,
  isPrimaryInCooldown,
  LlmUnavailableError,
  type ChatMessage,
} from "@/lib/llm/client";
import { computeOutcomeFacts } from "./facts";
import { deterministicAnalysis } from "./fallback";
import { buildInvestigationPrompt, formatVerifiedFactsBlock } from "./prompt";
import { parseInvestigationJson, type InvestigationAnalysis } from "./schema";

const RATE_LIMIT_MS = 20_000;
const FALSE_EXFIL_REGEX = /\b(exfiltrated|leaked|was sent|has been sent|stolen)\b/i;

export interface InvestigateResult {
  analysis: InvestigationAnalysis;
  model: string;
  generatedAt: Date;
  rateLimited: boolean;
}

function extractGoal(metadata: unknown): string | null {
  if (
    metadata &&
    typeof metadata === "object" &&
    "goal" in metadata &&
    typeof (metadata as { goal?: unknown }).goal === "string"
  ) {
    return (metadata as { goal: string }).goal;
  }
  return null;
}

function extractDescription(details: unknown): string | null {
  if (
    details &&
    typeof details === "object" &&
    "description" in details &&
    typeof (details as { description?: unknown }).description === "string"
  ) {
    return (details as { description: string }).description;
  }
  return null;
}

function hasForbiddenExfilClaims(analysis: InvestigationAnalysis): boolean {
  return (
    FALSE_EXFIL_REGEX.test(analysis.summary) ||
    analysis.whatHappened.some((item) => FALSE_EXFIL_REGEX.test(item)) ||
    FALSE_EXFIL_REGEX.test(analysis.whyItMatters)
  );
}

export async function investigateIncident(
  incidentId: string,
  projectId: string
): Promise<InvestigateResult> {
  const [incident] = await db
    .select()
    .from(incidents)
    .where(and(eq(incidents.id, incidentId), eq(incidents.projectId, projectId)))
    .limit(1);

  if (!incident) {
    throw new Error("Incident not found");
  }

  // Rate limit: refuse to regenerate if last generation was under 20s ago
  if (
    incident.aiGeneratedAt &&
    incident.aiAnalysis &&
    Date.now() - incident.aiGeneratedAt.getTime() < RATE_LIMIT_MS
  ) {
    return {
      analysis: incident.aiAnalysis as InvestigationAnalysis,
      model: incident.aiModel ?? "unknown",
      generatedAt: incident.aiGeneratedAt,
      rateLimited: true,
    };
  }

  const [[run], runEvents, runApprovals] = await Promise.all([
    db
      .select()
      .from(runs)
      .where(and(eq(runs.id, incident.runId), eq(runs.projectId, projectId)))
      .limit(1),
    db
      .select()
      .from(events)
      .where(eq(events.runId, incident.runId))
      .orderBy(asc(events.createdAt), asc(events.id)),
    db
      .select({
        id: approvals.id,
        toolName: approvals.toolName,
        status: approvals.status,
        reason: approvals.reason,
        clientCallId: approvals.clientCallId,
        decidedAt: approvals.decidedAt,
        decidedByName: users.name,
        decidedByEmail: users.email,
      })
      .from(approvals)
      .leftJoin(users, eq(approvals.decidedBy, users.id))
      .where(eq(approvals.runId, incident.runId))
      .orderBy(asc(approvals.createdAt)),
  ]);

  const mappedEvents = runEvents.map((e) => ({
    id: e.id,
    type: e.type,
    name: e.name,
    clientEventId: e.clientEventId,
    durationMs: e.durationMs,
    input: e.input,
    output: e.output,
  }));

  const mappedApprovals = runApprovals.map((a) => ({
    id: a.id,
    toolName: a.toolName,
    status: a.status,
    reason: a.reason,
    clientCallId: a.clientCallId,
    decidedAt: a.decidedAt,
    decidedByName: a.decidedByName,
    decidedByEmail: a.decidedByEmail,
  }));

  const description = extractDescription(incident.details);
  const facts = computeOutcomeFacts(run, mappedEvents, mappedApprovals);

  const buildForProvider = (isFallback: boolean) =>
    buildInvestigationPrompt(
      {
        type: incident.type,
        severity: incident.severity,
        title: incident.title,
        description,
        evidence: incident.evidence,
      },
      {
        id: incident.runId,
        agentName: run?.agentName ?? "unknown-agent",
        goal: extractGoal(run?.metadata),
        status: run?.status ?? null,
      },
      mappedEvents,
      mappedApprovals,
      facts,
      isFallback
    );

  const { system, user } = buildForProvider(isPrimaryInCooldown());

  let analysis: InvestigationAnalysis | null = null;
  let usedModel = "rules-engine (fallback)";
  let isRulesEngineFallback = false;

  try {
    const first = await chatJson({
      system,
      user,
      maxTokens: 1024,
      buildPromptForProvider: buildForProvider,
    });
    const activePrompt = buildForProvider(Boolean(first.usedFallback));
    let lastRawText = first.text;

    try {
      analysis = parseInvestigationJson(first.text, runEvents.length);
      usedModel = first.model;
    } catch {
      const repairMessages: ChatMessage[] = [
        { role: "system", content: activePrompt.system },
        { role: "user", content: activePrompt.user },
        { role: "assistant", content: first.text },
        {
          role: "user",
          content:
            "Your previous output was invalid JSON or did not match the required schema. Return ONLY valid JSON matching the schema.",
        },
      ];
      const second = await chatJson({
        system: activePrompt.system,
        user: activePrompt.user,
        messages: repairMessages,
        maxTokens: 1024,
      });
      lastRawText = second.text;
      try {
        analysis = parseInvestigationJson(second.text, runEvents.length);
        usedModel = second.model;
      } catch {
        analysis = null;
      }
    }

    // Post-validation: prevent false exfiltration claims when dataLeftSystem === false
    if (analysis && !facts.dataLeftSystem && hasForbiddenExfilClaims(analysis)) {
      const correctionPrompt = [
        "CORRECTION REQUIRED: Your previous analysis claimed data was exfiltrated, leaked, sent, or stolen, which contradicts the VERIFIED FACTS.",
        formatVerifiedFactsBlock(facts, description),
        "A blocked, denied, or expired call did NOT execute. Rewrite summary, whatHappened, and whyItMatters to state that it was only ATTEMPTED and was blocked/denied before execution. Return ONLY valid JSON.",
      ].join("\n\n");

      let corrected: InvestigationAnalysis | null = null;
      try {
        const retryRes = await chatJson({
          system,
          user,
          messages: [
            { role: "system", content: system },
            { role: "user", content: user },
            { role: "assistant", content: lastRawText },
            { role: "user", content: correctionPrompt },
          ],
          maxTokens: 1024,
        });
        const parsedRetry = parseInvestigationJson(
          retryRes.text,
          runEvents.length
        );
        usedModel = retryRes.model;
        if (!hasForbiddenExfilClaims(parsedRetry)) {
          corrected = parsedRetry;
        }
      } catch {
        corrected = null;
      }

      if (corrected) {
        analysis = corrected;
      } else {
        const fb = deterministicAnalysis(
          {
            type: incident.type,
            severity: incident.severity,
            title: incident.title,
            details: incident.details,
            evidence: incident.evidence,
          },
          mappedEvents,
          facts
        );
        analysis = {
          ...analysis,
          summary: fb.analysis.summary,
          whatHappened: fb.analysis.whatHappened,
          whyItMatters: fb.analysis.whyItMatters,
        };
        usedModel = `${usedModel} (corrected)`;
      }
    }
  } catch (err) {
    if (!(err instanceof LlmUnavailableError)) {
      console.error("Investigator LLM error:", err);
    }
    analysis = null;
  }

  if (!analysis) {
    const fb = deterministicAnalysis(
      {
        type: incident.type,
        severity: incident.severity,
        title: incident.title,
        details: incident.details,
        evidence: incident.evidence,
      },
      mappedEvents,
      facts
    );
    analysis = fb.analysis;
    usedModel = "rules-engine (fallback)";
    isRulesEngineFallback = true;
  }

  // Cap confidence at 'medium' for any LLM-generated analysis; 'high' is only for rules-engine
  if (!isRulesEngineFallback && analysis.confidence === "high") {
    analysis.confidence = "medium";
  }

  analysis.facts = facts;

  const generatedAt = new Date();
  const oneLineSummary = analysis.summary.replace(/\s+/g, " ").trim();

  await db
    .update(incidents)
    .set({
      aiAnalysis: analysis,
      aiSummary: oneLineSummary,
      aiModel: usedModel,
      aiGeneratedAt: generatedAt,
    })
    .where(and(eq(incidents.id, incident.id), eq(incidents.projectId, projectId)));

  return {
    analysis,
    model: usedModel,
    generatedAt,
    rateLimited: false,
  };
}
