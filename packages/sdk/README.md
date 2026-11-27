# @agentaudit/sdk

Lightweight, zero-dependency TypeScript SDK for AgentAudit observability and runtime governance.

## Quickstart

```ts
import { AgentAudit, RunKilledError } from "@agentaudit/sdk";

const audit = new AgentAudit({
  apiKey: process.env.AGENTAUDIT_API_KEY!,
  agentName: "research-agent",
});

const run = audit.startRun({ goal: "Summarize Q3 metrics" });
try {
  await run.llm({ name: "plan", model: "gpt-4o-mini", tokensIn: 120, tokensOut: 35, durationMs: 310 });
  const data = await run.tool("search_web", { query: "Q3 metrics" }, async (inp) => ({ results: [inp.query] }));
  await run.end("success");
} catch (err) {
  if (err instanceof RunKilledError) console.log("Stopped from AgentAudit dashboard");
  else await run.end("failed", { error: err });
}
```
