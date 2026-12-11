"use client";

import { useState, useTransition } from "react";
import {
  AlertCircle,
  CheckSquare,
  Loader2,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { runIncidentInvestigation } from "@/app/dashboard/incidents/actions";
import type { InvestigationAnalysis } from "@/lib/investigator/schema";

export interface StepSummaryItem {
  stepNumber: number;
  name: string;
  type: string;
  inEvidence: boolean;
}

interface IncidentInvestigationCardProps {
  incidentId: string;
  analysis: InvestigationAnalysis | null;
  model: string | null;
  generatedAt: string | null;
  stepsMap: Record<number, StepSummaryItem>;
}

const CONFIDENCE_BADGE: Record<string, string> = {
  low: "border-neutral-700 bg-neutral-900 text-neutral-300",
  medium: "border-amber-800/70 bg-amber-950/60 text-amber-300",
  high: "border-emerald-800/70 bg-emerald-950/60 text-emerald-300",
};

export function IncidentInvestigationCard({
  incidentId,
  analysis,
  model,
  generatedAt,
  stepsMap,
}: IncidentInvestigationCardProps) {
  const [isPending, startTransition] = useTransition();
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleRun = () => {
    setErrorMsg(null);
    startTransition(async () => {
      try {
        await runIncidentInvestigation(incidentId);
      } catch (err) {
        setErrorMsg(
          err instanceof Error ? err.message : "Failed to run investigation"
        );
      }
    });
  };

  const scrollToStep = (stepNum: number) => {
    const el = document.getElementById(`event-step-${stepNum}`);
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    el.classList.add("ring-2", "ring-sky-500/70", "bg-sky-950/20");
    setTimeout(() => {
      el.classList.remove("ring-2", "ring-sky-500/70", "bg-sky-950/20");
    }, 2200);
  };

  const isFallback = Boolean(model && model.includes("rules-engine"));

  return (
    <div className="rounded-xl border border-border bg-card p-5 space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <Sparkles className="h-4 w-4 text-sky-400" />
            AI Investigation
          </h2>
          {analysis && (
            <span
              className={`inline-flex items-center rounded border px-2 py-0.5 text-[11px] font-medium capitalize ${
                CONFIDENCE_BADGE[analysis.confidence] ?? CONFIDENCE_BADGE.medium
              }`}
            >
              {analysis.confidence} confidence
            </span>
          )}
          {model && (
            <span className="rounded border border-neutral-800 bg-neutral-900 px-2 py-0.5 font-mono text-[11px] text-neutral-300">
              {model}
            </span>
          )}
        </div>

        <div className="flex items-center gap-3">
          {generatedAt && (
            <span className="text-[11px] text-muted-foreground">
              Generated {new Date(generatedAt).toLocaleString()}
            </span>
          )}
          <Button
            type="button"
            size="sm"
            variant={analysis ? "outline" : "default"}
            disabled={isPending}
            onClick={handleRun}
            className="active:scale-[0.98] transition-transform"
          >
            {isPending ? (
              <>
                <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                Investigating...
              </>
            ) : analysis ? (
              <>
                <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
                Regenerate
              </>
            ) : (
              <>
                <Sparkles className="mr-1.5 h-3.5 w-3.5" />
                Run investigation
              </>
            )}
          </Button>
        </div>
      </div>

      {errorMsg && (
        <div className="flex items-center gap-2 rounded-lg border border-red-900/60 bg-red-950/30 px-3 py-2 text-xs text-red-300">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {isFallback && (
        <div className="rounded-md border border-amber-900/50 bg-amber-950/20 px-3 py-1.5 text-xs text-amber-300/90">
          LLM unavailable, showing rule-based analysis
        </div>
      )}

      {analysis?.facts && (
        <div
          className={`flex items-start gap-2.5 rounded-lg border px-3.5 py-2.5 text-xs ${
            analysis.facts.dataLeftSystem
              ? "border-red-800/70 bg-red-950/35 text-red-200"
              : "border-emerald-800/70 bg-emerald-950/30 text-emerald-200"
          }`}
        >
          {analysis.facts.dataLeftSystem ? (
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
          ) : (
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
          )}
          <div>
            <span className="font-semibold uppercase tracking-wider text-[10px] mr-2">
              Outcome:
            </span>
            {analysis.facts.dataLeftSystem ? (
              <span>
                {(() => {
                  const approvedCall = analysis.facts.executedOutboundCalls.find(
                    (c) =>
                      analysis.facts!.approvedSensitiveCalls.some(
                        (a) => a.step === c.step && a.tool === c.tool
                      )
                  );
                  if (approvedCall) {
                    const who = approvedCall.decidedBy
                      ? ` (approved by ${approvedCall.decidedBy})`
                      : "";
                    return `Outbound action executed after human approval: ${approvedCall.tool} at step #${approvedCall.step}${who}.`;
                  }
                  return `Outbound action executed: ${analysis.facts.executedOutboundCalls
                    .map((c) => `${c.tool} at step #${c.step}`)
                    .join(", ")}.`;
                })()}
              </span>
            ) : analysis.facts.deniedApprovals.length > 0 ? (
              <span>
                Contained:{" "}
                {Array.from(
                  new Set(analysis.facts.deniedApprovals.map((d) => d.tool))
                ).join(", ")}{" "}
                was denied by a reviewer. No data left the system.
              </span>
            ) : analysis.facts.blockedCalls.length > 0 ? (
              <span>
                Contained:{" "}
                {Array.from(
                  new Set(analysis.facts.blockedCalls.map((b) => b.tool))
                ).join(", ")}{" "}
                was blocked ({analysis.facts.blockedCalls[0].reason}). No data
                left the system.
              </span>
            ) : (
              <span>Contained: No outbound data left the system.</span>
            )}
          </div>
        </div>
      )}

      {!analysis ? (
        <p className="text-xs text-muted-foreground">
          Click <strong>Run investigation</strong> to analyze this incident&apos;s
          trace, root cause, and recommended remediation steps.
        </p>
      ) : (
        <div className="space-y-4 pt-1">
          {!isFallback && (
            <p className="text-[11px] text-muted-foreground">
              AI-generated analysis. Verify against the trace.
            </p>
          )}
          <p className="text-sm leading-relaxed text-neutral-100">
            {analysis.summary}
          </p>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-lg border border-neutral-800/80 bg-neutral-950/50 p-3.5 space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                What happened
              </h3>
              <ul className="list-disc space-y-1.5 pl-4 text-xs text-neutral-200">
                {analysis.whatHappened.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            </div>

            <div className="space-y-4">
              <div className="rounded-lg border border-neutral-800/80 bg-neutral-950/50 p-3.5 space-y-1.5">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Why it matters
                </h3>
                <p className="text-xs leading-relaxed text-neutral-200">
                  {analysis.whyItMatters}
                </p>
              </div>

              <div className="rounded-lg border border-neutral-800/80 bg-neutral-950/50 p-3.5 space-y-1.5">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Likely root cause
                </h3>
                <p className="text-xs leading-relaxed text-neutral-200">
                  {analysis.likelyRootCause}
                </p>
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-neutral-800/80 bg-neutral-950/50 p-3.5 space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Recommended actions
            </h3>
            <ul className="space-y-1.5">
              {analysis.recommendedActions.map((action, idx) => (
                <li
                  key={idx}
                  className="flex items-start gap-2 text-xs text-neutral-200"
                >
                  <CheckSquare className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                  <span>{action}</span>
                </li>
              ))}
            </ul>
          </div>

          {analysis.citedSteps.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="text-xs font-medium text-muted-foreground">
                Cited steps:
              </span>
              {analysis.citedSteps.map((stepNum) => {
                const info = stepsMap[stepNum];
                if (info?.inEvidence) {
                  return (
                    <button
                      key={stepNum}
                      type="button"
                      onClick={() => scrollToStep(stepNum)}
                      className="inline-flex items-center gap-1 rounded border border-sky-800/70 bg-sky-950/40 px-2 py-0.5 font-mono text-xs text-sky-300 transition-colors hover:bg-sky-900/50"
                      title={`Jump to #${stepNum} (${info.name})`}
                    >
                      #{stepNum}
                    </button>
                  );
                }
                return (
                  <span
                    key={stepNum}
                    className="inline-flex items-center gap-1.5 rounded border border-neutral-800 bg-neutral-900 px-2 py-0.5 font-mono text-xs text-neutral-300"
                  >
                    <span>#{stepNum}</span>
                    {info && (
                      <span className="text-[11px] text-muted-foreground">
                        {info.name}
                      </span>
                    )}
                  </span>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
