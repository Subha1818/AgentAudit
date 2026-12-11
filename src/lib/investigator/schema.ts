import { z } from "zod";
import type { OutcomeFacts } from "./facts";

export const approvalDecisionCallSchema = z.object({
  step: z.number(),
  tool: z.string(),
  decidedBy: z.string().nullable().optional(),
  decidedAt: z.string().nullable().optional(),
});

export const outcomeFactsSchema = z.object({
  runStatus: z.string(),
  blockedCalls: z.array(
    z.object({ step: z.number(), tool: z.string(), reason: z.string() })
  ),
  deniedApprovals: z.array(z.object({ step: z.number(), tool: z.string() })),
  approvedSensitiveCalls: z.array(approvalDecisionCallSchema),
  executedOutboundCalls: z.array(approvalDecisionCallSchema),
  dataLeftSystem: z.boolean(),
});

export const investigationAnalysisSchema = z.object({
  summary: z.string().min(1).max(400),
  whatHappened: z.array(z.string().min(1)).min(2).max(6),
  whyItMatters: z.string().min(1),
  likelyRootCause: z.string().min(1),
  recommendedActions: z.array(z.string().min(1)).min(2).max(5),
  citedSteps: z.array(z.number().int()),
  confidence: z.enum(["low", "medium", "high"]),
  facts: outcomeFactsSchema.optional(),
});

export type InvestigationAnalysis = z.infer<typeof investigationAnalysisSchema> & {
  facts?: OutcomeFacts;
};

export function stripMarkdownFences(raw: string): string {
  const trimmed = raw.trim();
  const fenceMatch = trimmed.match(/^```(?:json)?\s*\r?\n?([\s\S]*?)\r?\n?```$/i);
  if (fenceMatch) {
    return fenceMatch[1].trim();
  }
  return trimmed;
}

export function clampCitedSteps(
  citedSteps: number[],
  maxStepNumber: number
): number[] {
  if (maxStepNumber <= 0) return [];
  const valid = new Set<number>();
  for (const step of citedSteps) {
    if (Number.isInteger(step) && step >= 1 && step <= maxStepNumber) {
      valid.add(step);
    }
  }
  return Array.from(valid).sort((a, b) => a - b);
}

export function parseInvestigationJson(
  rawText: string,
  maxStepNumber: number
): InvestigationAnalysis {
  const cleaned = stripMarkdownFences(rawText);
  const parsedJson: unknown = JSON.parse(cleaned);
  const validated = investigationAnalysisSchema.parse(parsedJson);
  return {
    ...validated,
    citedSteps: clampCitedSteps(validated.citedSteps, maxStepNumber),
  };
}
