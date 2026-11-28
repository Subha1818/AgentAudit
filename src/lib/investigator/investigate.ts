import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { events, incidents, runs } from "@/db/schema";
import { chatJson, LlmUnavailableError, type ChatMessage } from "@/lib/llm/client";
import { deterministicAnalysis } from "./fallback";
import { buildInvestigationPrompt } from "./prompt";
import { parseInvestigationJson, type InvestigationAnalysis } from "./schema";

const RATE_LIMIT_MS = 20_000;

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

  const [[run], runEvents] = await Promise.all([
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
  ]);

  const { system, user } = buildInvestigationPrompt(
    {
      type: incident.type,
      severity: incident.severity,
      title: incident.title,
      description: extractDescription(incident.details),
      evidence: incident.evidence,
    },
    {
      id: incident.runId,
      agentName: run?.agentName ?? "unknown-agent",
      goal: extractGoal(run?.metadata),
      status: run?.status ?? null,
    },
    runEvents.map((e) => ({
      id: e.id,
      type: e.type,
      name: e.name,
      durationMs: e.durationMs,
      input: e.input,
      output: e.output,
    }))
  );

  let analysis: InvestigationAnalysis | null = null;
  let usedModel = "rules-engine (fallback)";

  try {
    const first = await chatJson({ system, user, maxTokens: 1024 });
    try {
      analysis = parseInvestigationJson(first.text, runEvents.length);
      usedModel = first.model;
    } catch {
      // Retry once with repair prompt
      const repairMessages: ChatMessage[] = [
        { role: "system", content: system },
        { role: "user", content: user },
        { role: "assistant", content: first.text },
        {
          role: "user",
          content:
            "Your previous output was invalid JSON or did not match the required schema. Return ONLY valid JSON matching the schema.",
        },
      ];
      const second = await chatJson({
        system,
        user,
        messages: repairMessages,
        maxTokens: 1024,
      });
      try {
        analysis = parseInvestigationJson(second.text, runEvents.length);
        usedModel = second.model;
      } catch {
        analysis = null;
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
      runEvents.map((e) => ({
        id: e.id,
        type: e.type,
        name: e.name,
        input: e.input,
      }))
    );
    analysis = fb.analysis;
    usedModel = "rules-engine (fallback)";
  }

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
