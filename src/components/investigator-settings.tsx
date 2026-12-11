"use client";

import { useState, useTransition } from "react";
import { Bot, Loader2, Trash2, Wifi } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  resetDemoData,
  testInvestigatorConnection,
} from "@/app/dashboard/settings/actions";

interface InvestigatorSettingsProps {
  primaryModel: string;
  primaryHost: string;
  fallbackModel: string | null;
  fallbackHost: string | null;
  autoInvestigate: boolean;
}

export function InvestigatorSettings({
  primaryModel,
  primaryHost,
  fallbackModel,
  fallbackHost,
  autoInvestigate,
}: InvestigatorSettingsProps) {
  const [isTesting, startTestTransition] = useTransition();
  const [isResetting, startResetTransition] = useTransition();
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [resetMessage, setResetMessage] = useState<string | null>(null);

  const handleTest = () => {
    setTestResult(null);
    startTestTransition(async () => {
      const res = await testInvestigatorConnection();
      setTestResult(res);
    });
  };

  const handleReset = () => {
    if (
      !window.confirm(
        "Delete ALL runs, events, incidents, and approvals for this project? API keys and policies will be kept."
      )
    ) {
      return;
    }
    setResetMessage(null);
    startResetTransition(async () => {
      await resetDemoData();
      setResetMessage("Demo data cleared.");
    });
  };

  return (
    <div className="rounded-xl border border-border bg-card p-6 space-y-5">
      <div>
        <h2 className="flex items-center gap-2 text-base font-semibold text-foreground">
          <Bot className="h-4 w-4 text-sky-400" /> Investigator
        </h2>
        <p className="mt-1 text-xs text-muted-foreground">
          AI incident root-cause investigator configuration (server-side only;
          API keys are never exposed).
        </p>
      </div>

      <div className="grid gap-3 rounded-lg border border-neutral-800 bg-neutral-950/60 p-4 text-xs sm:grid-cols-2">
        <div>
          <span className="text-muted-foreground">Primary Model</span>
          <p className="mt-0.5 font-mono text-foreground">{primaryModel}</p>
        </div>
        <div>
          <span className="text-muted-foreground">Primary Host</span>
          <p className="mt-0.5 font-mono text-foreground">{primaryHost}</p>
        </div>
        <div>
          <span className="text-muted-foreground">Auto-investigate</span>
          <p className="mt-0.5 font-mono text-foreground">
            {autoInvestigate ? "on" : "off"}
          </p>
        </div>
        {fallbackModel && fallbackHost && (
          <>
            <div>
              <span className="text-muted-foreground">Fallback Model</span>
              <p className="mt-0.5 font-mono text-foreground">{fallbackModel}</p>
            </div>
            <div>
              <span className="text-muted-foreground">Fallback Host</span>
              <p className="mt-0.5 font-mono text-foreground">{fallbackHost}</p>
            </div>
          </>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={isTesting}
          onClick={handleTest}
        >
          {isTesting ? (
            <>
              <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
              Testing...
            </>
          ) : (
            <>
              <Wifi className="mr-1.5 h-3.5 w-3.5" />
              Test connection
            </>
          )}
        </Button>

        {testResult && (
          <span
            className={`text-xs ${
              testResult.ok ? "text-emerald-400" : "text-red-400"
            }`}
          >
            {testResult.message}
          </span>
        )}
      </div>

      <div className="border-t border-border pt-5">
        <h3 className="text-sm font-semibold text-red-400">Danger Zone</h3>
        <p className="mt-1 text-xs text-muted-foreground">
          Clear all runs, events, incidents, and approvals for this project. API
          keys, policies, and project settings are preserved.
        </p>
        <div className="mt-3 flex items-center gap-3">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={isResetting}
            onClick={handleReset}
            className="border-red-900/80 bg-red-950/30 text-red-300 hover:bg-red-950 hover:text-red-200"
          >
            {isResetting ? (
              <>
                <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                Resetting...
              </>
            ) : (
              <>
                <Trash2 className="mr-1.5 h-3.5 w-3.5" />
                Reset demo data
              </>
            )}
          </Button>
          {resetMessage && (
            <span className="text-xs text-emerald-400">{resetMessage}</span>
          )}
        </div>
      </div>
    </div>
  );
}
