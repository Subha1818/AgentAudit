# AgentAudit Demo Agent

Example tool-calling AI agent instrumented with `@agentaudit/sdk`.

## Setup

1. Copy `.env.example` to `.env` and set `AGENTAUDIT_API_KEY` (from `/dashboard/settings`).
2. Run in scripted mode (no LLM required) or live mode (e.g. Ollama `llama3.2`):

```bash
npm run demo -w examples/demo-agent -- normal --scripted
npm run demo -w examples/demo-agent -- loop --scripted
npm run demo -w examples/demo-agent -- injection --scripted
npm run demo -w examples/demo-agent -- normal
```
