# @agentaudit/sdk

Lightweight, zero-dependency TypeScript SDK for AgentAudit observability and runtime governance.

## Quickstart

```ts
import { AgentAudit, RunKilledError, ToolBlockedError } from "@agentaudit/sdk";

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
  else if (err instanceof ToolBlockedError) await run.end("blocked");
  else await run.end("failed", { error: err });
}
```

## Approval gate

Every `run.tool(...)` call first checks `POST /api/v1/guard` against your project's policies and runtime risk context:

- **allow**: executes the tool normally.
- **pending**: pauses and polls `/api/v1/approvals/:id` every second (up to `approvalTimeoutMs`, default `300000` ms) until approved or denied in the dashboard. Use `onApprovalPending` to notify your user.
- **block / denied / expired**: throws `ToolBlockedError` (`{ toolName, reason, status }`) without running the tool.
- **killed**: throws `RunKilledError` immediately.
- **`failMode`**: `'open'` (default, logs a warning and runs if guard is unreachable) or `'closed'` (throws `ToolBlockedError`).
