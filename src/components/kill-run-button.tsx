"use client";

import { useTransition } from "react";
import { Loader2, OctagonX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { killRun } from "@/app/dashboard/runs/[id]/actions";

interface KillRunButtonProps {
  runId: string;
}

export function KillRunButton({ runId }: KillRunButtonProps) {
  const [isPending, startTransition] = useTransition();

  const handleKill = () => {
    if (
      !window.confirm(
        "Kill this running agent? It will stop on its next SDK call."
      )
    ) {
      return;
    }
    const fd = new FormData();
    fd.set("runId", runId);
    startTransition(async () => {
      await killRun(fd);
    });
  };

  return (
    <Button
      type="button"
      size="sm"
      disabled={isPending}
      onClick={handleKill}
      className="border border-red-800/80 bg-red-600 text-white hover:bg-red-500 active:scale-[0.97] transition-transform"
    >
      {isPending ? (
        <>
          <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
          Killing...
        </>
      ) : (
        <>
          <OctagonX className="mr-1.5 h-3.5 w-3.5" />
          Kill run
        </>
      )}
    </Button>
  );
}
