"use client";

import { useState } from "react";
import { Check, Code2, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";

interface IntegrationCardProps {
  origin: string;
}

export function IntegrationCard({ origin }: IntegrationCardProps) {
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [copiedSnippet, setCopiedSnippet] = useState(false);

  const ingestUrl = `${origin}/api/v1/ingest`;
  const snippet = `import { AgentAudit } from "@agentaudit/sdk";

const audit = new AgentAudit({
  apiKey: process.env.AGENTAUDIT_API_KEY!, // aa_live_...
  baseUrl: "${origin}",
  agentName: "my-agent",
});

const run = audit.startRun({ goal: "Process task" });
const res = await run.tool("search_web", { query: "docs" }, async (inp) => ({ ok: true, inp }));
await run.end("success");`;

  const copyText = async (text: string, which: "url" | "snippet") => {
    await navigator.clipboard.writeText(text);
    if (which === "url") {
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 1800);
    } else {
      setCopiedSnippet(true);
      setTimeout(() => setCopiedSnippet(false), 1800);
    }
  };

  return (
    <div className="rounded-xl border border-border bg-card p-6 space-y-4">
      <div>
        <h2 className="flex items-center gap-2 text-base font-semibold text-foreground">
          <Code2 className="h-4 w-4 text-emerald-400" /> Integration
        </h2>
        <p className="mt-1 text-xs text-muted-foreground">
          Connect any Node.js or TypeScript agent using{" "}
          <code className="rounded bg-neutral-900 px-1 py-0.5 font-mono text-neutral-300">
            @agentaudit/sdk
          </code>{" "}
          or direct HTTP ingestion.
        </p>
      </div>

      <div className="space-y-1.5">
        <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
          Ingest Endpoint
        </span>
        <div className="flex items-center gap-2">
          <code className="flex-1 overflow-x-auto rounded-md border border-neutral-800 bg-neutral-950 px-3 py-2 font-mono text-xs text-neutral-200">
            {ingestUrl}
          </code>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => copyText(ingestUrl, "url")}
          >
            {copiedUrl ? (
              <>
                <Check className="mr-1.5 h-3.5 w-3.5 text-emerald-400" />
                Copied
              </>
            ) : (
              <>
                <Copy className="mr-1.5 h-3.5 w-3.5" />
                Copy
              </>
            )}
          </Button>
        </div>
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
            SDK Quickstart
          </span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-7 px-2.5 text-xs"
            onClick={() => copyText(snippet, "snippet")}
          >
            {copiedSnippet ? (
              <>
                <Check className="mr-1 h-3 w-3 text-emerald-400" />
                Copied
              </>
            ) : (
              <>
                <Copy className="mr-1 h-3 w-3" />
                Copy snippet
              </>
            )}
          </Button>
        </div>
        <pre className="overflow-x-auto rounded-lg border border-neutral-800 bg-neutral-950 p-3 font-mono text-xs text-neutral-300">
          {snippet}
        </pre>
      </div>
    </div>
  );
}
