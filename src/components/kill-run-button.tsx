"use client";

import { OctagonX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { killRun } from "@/app/dashboard/runs/[id]/actions";

interface KillRunButtonProps {
  runId: string;
}

export function KillRunButton({ runId }: KillRunButtonProps) {
  return (
    <form
      action={killRun}
      onSubmit={(e) => {
        if (
          !window.confirm(
            "Kill this running agent? It will stop on its next SDK call."
          )
        ) {
          e.preventDefault();
        }
      }}
    >
      <input type="hidden" name="runId" value={runId} />
      <Button
        type="submit"
        size="sm"
        className="border border-red-800/80 bg-red-600 text-white hover:bg-red-500"
      >
        <OctagonX className="mr-1.5 h-3.5 w-3.5" />
        Kill run
      </Button>
    </form>
  );
}
