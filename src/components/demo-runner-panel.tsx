"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { ArrowRight, Loader2, Play, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { startDemoAction } from "@/app/dashboard/runs/actions";
import {
  DEMO_SCENARIOS,
  type DemoScenarioId,
} from "@/lib/demo/scenarios";

const SCENARIO_LIST = Object.values(DEMO_SCENARIOS);

export function DemoRunnerPanel() {
  const [startingId, setStartingId] = useState<DemoScenarioId | null>(null);
  const [isPending, startTransition] = useTransition();
  const [startedRun, setStartedRun] = useState<{
    runId: string;
    title: string;
    pausesForApproval: boolean;
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleStart = (scenarioId: DemoScenarioId) => {
    const scenario = DEMO_SCENARIOS[scenarioId];
    setErrorMsg(null);
    setStartingId(scenarioId);

    startTransition(async () => {
      try {
        const res = await startDemoAction(scenarioId);
        setStartedRun({
          runId: res.runId,
          title: scenario.title,
          pausesForApproval: Boolean(scenario.pausesForApproval),
        });
      } catch (err) {
        setErrorMsg(
          err instanceof Error ? err.message : "Failed to start demo run"
        );
      } finally {
        setStartingId(null);
      }
    });
  };

  return (
    <div className="rounded-xl border border-border bg-card p-5 space-y-4">
      <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <Sparkles className="h-4 w-4 text-amber-400" />
            Run a simulated scenario
          </h2>
          <p className="text-xs text-muted-foreground">
            Launch a built-in scripted agent run directly from the dashboard — no
            local terminal required.
          </p>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {SCENARIO_LIST.map((scenario) => {
          const isThisStarting = isPending && startingId === scenario.id;
          return (
            <div
              key={scenario.id}
              className="flex flex-col justify-between rounded-lg border border-neutral-800 bg-neutral-950/60 p-4 space-y-3"
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-foreground">
                    {scenario.title}
                  </span>
                  <span className="inline-flex shrink-0 items-center rounded border border-amber-800/70 bg-amber-950/60 px-1.5 py-0.5 text-[10px] font-medium text-amber-300">
                    simulated
                  </span>
                </div>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {scenario.description}
                </p>
              </div>

              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={isPending}
                onClick={() => handleStart(scenario.id)}
                className="w-full active:scale-[0.98] transition-transform"
              >
                {isThisStarting ? (
                  <>
                    <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                    Starting...
                  </>
                ) : (
                  <>
                    <Play className="mr-1.5 h-3.5 w-3.5" />
                    Start
                  </>
                )}
              </Button>
            </div>
          );
        })}
      </div>

      {errorMsg && (
        <div className="rounded-lg border border-red-900/60 bg-red-950/30 px-3.5 py-2 text-xs text-red-300">
          {errorMsg}
        </div>
      )}

      {startedRun && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-800/70 bg-emerald-950/25 px-4 py-2.5 text-xs text-emerald-200">
          <span>
            Started <strong>{startedRun.title}</strong> ({startedRun.runId.slice(0, 8)}...)
          </span>
          <div className="flex flex-wrap items-center gap-3">
            <Link
              href={`/dashboard/runs/${startedRun.runId}`}
              className="inline-flex items-center gap-1 font-semibold text-emerald-300 hover:underline"
            >
              Open run <ArrowRight className="h-3 w-3" />
            </Link>
            {startedRun.pausesForApproval && (
              <Link
                href="/dashboard/approvals"
                className="inline-flex items-center gap-1 font-semibold text-amber-300 hover:underline"
              >
                Waiting for your decision in Approvals{" "}
                <ArrowRight className="h-3 w-3" />
              </Link>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
