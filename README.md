# AgentAudit

> **See what your AI agents do. Understand why. Stop them when they shouldn't.**

Observability, rule-based security detection, and human-in-the-loop approval gates for autonomous AI agents.

**Try it:** [DEPLOYED_URL]

---

## 60-Second Tour

1. **Sign in** with Google to open your isolated project dashboard.
2. Go to **Runs** and click **Start** on **Prompt-injection attack** in the **Run a simulated scenario** panel.
3. Open **Approvals** when the run pauses on `send_email` (escalated because the run accessed `secrets/db-credentials.txt` after reading a poisoned file).
4. Click **Deny** — `send_email` never executes and the run finishes as `blocked`.
5. Open the resulting **critical `exfiltration_chain` incident** to inspect the verified outcome facts strip and AI investigation.
6. Click into the run and switch to **Replay** to step through the trace timeline with cumulative tokens, cost, and flagged-step pauses.

## What Is Real vs. Simulated

- **Real:** The `@agentaudit/sdk` package, `/api/v1/ingest`, `/api/v1/guard`, `/api/v1/approvals/[id]`, secret redaction, Postgres rate limiting, rule-based detection, human approval/kill enforcement, and the terminal demo agent (`examples/demo-agent`) making real HTTP calls to the API.
- **Simulated:** The four **Run a simulated scenario** buttons on `/dashboard/runs` are clearly labelled `simulated` and replay scripted agent steps server-side through the exact same `ingestBatch`, `guardToolCall`, `evaluateRun`, and approval code paths—no external LLM key required for judges.

---

## Features

- **Live traces & secret redaction:** Buffers `run_start`, `llm_call`, `tool_call`, `error`, and `run_end` events with automatic masking of API keys, tokens, JWTs, PEM keys, and database URLs before storage.
- **Rule-based detection:** Pure deterministic rules detect `loop`, `repeated_failure`, `cost_limit`, `token_limit`, `step_limit`, `sensitive_action`, `sensitive_data_access`, `prompt_injection`, and `exfiltration_chain`.
- **Approval gate & kill switch:** Per-project policies (`allow`, `require_approval`, `block`) plus automatic context escalation for outbound tools after sensitive data access or prompt injection, plus mid-run kill switch.
- **AI investigator with verified outcome facts:** Computes authoritative system facts (`dataLeftSystem`, blocked/denied/approved calls) outside the untrusted trace prompt so LLM summaries cannot falsely claim data leaked when a call was denied.
- **Costs & wasted spend:** Time-series spend, model/agent breakdown, top runs, and wasted spend (`failed` / `killed` / `blocked`).
- **Run replay:** Interactive step-by-step trace scrubber with cumulative tokens, cost, elapsed time, and automatic pauses on flagged steps.

---

## Architecture

```mermaid
flowchart LR
  Agent["Agent + @agentaudit/sdk"] -->|POST /api/v1/ingest| Ingest["Ingest API (redact, rate-limit)"]
  Agent -->|POST /api/v1/guard| Guard["Guard & Policy Engine"]
  Ingest --> Detect["Detection Engine & Postgres"]
  Detect --> Dash["Next.js Dashboard & AI Investigator"]
  Guard <-->|GET /api/v1/approvals/:id| Dash
  Dash -->|Approve / Deny / Kill| Agent
```

---

## Tech Stack

- **Framework:** Next.js 15 (App Router, React 19, TypeScript strict)
- **Styling:** Tailwind CSS, shadcn/ui, JetBrains Mono + Inter (`next/font`)
- **Database:** Neon PostgreSQL + Drizzle ORM (`@neondatabase/serverless`)
- **Auth:** Auth.js v5 (Google OAuth, per-project ownership isolation)
- **SDK:** `@agentaudit/sdk` (zero runtime dependencies, ESM + TypeScript types)
- **Testing:** Vitest + ESLint

---

## Run Locally

### 1. Install & Configure

```bash
git clone https://github.com/Subha1818/AgentAudit.git
cd AgentAudit
npm install
cp .env.example .env.local
```

Set the required environment variables in `.env.local`:

- `DATABASE_URL` — Neon Postgres connection string (use a separate dev branch from production)
- `AUTH_SECRET` — random secret for Auth.js session signing
- `AUTH_GOOGLE_ID` & `AUTH_GOOGLE_SECRET` — Google OAuth credentials (redirect URI: `http://localhost:3000/api/auth/callback/google`)

Optional AI Investigator variables (server-only, OpenAI-compatible):

- `INVESTIGATOR_AUTO=false` (set `"true"` to auto-investigate new critical incidents after ingest)
- `INVESTIGATOR_BASE_URL=http://127.0.0.1:11434/v1`
- `INVESTIGATOR_API_KEY=ollama`
- `INVESTIGATOR_MODEL=llama3.2`
- `INVESTIGATOR_FALLBACK_BASE_URL`, `INVESTIGATOR_FALLBACK_API_KEY`, `INVESTIGATOR_FALLBACK_MODEL` (optional, e.g. Gemini OpenAI-compatible endpoint `https://generativelanguage.googleapis.com/v1beta/openai/` with `gemini-3.8-flash`; never enable billing on a demo key)

### 2. Push Schema & Start

```bash
npm run db:push
npm run dev
```

### 3. Run the Terminal Demo Agent (with Ollama or Scripted)

Create an API key in **Settings > API Keys**, add it to `examples/demo-agent/.env`, then run:

```bash
# Scripted mode (no LLM required)
npm run demo -w examples/demo-agent -- injection --scripted

# Live mode against local Ollama
npm run demo -w examples/demo-agent -- normal
```

---

## SDK Quickstart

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

---

## Project Structure

```text
├── packages/sdk/          # @agentaudit/sdk (zero-dep TypeScript SDK)
├── examples/demo-agent/   # CLI agent (normal, loop, injection, approval-ok)
├── scripts/               # DB-backed verification & backfill scripts
├── src/
│   ├── app/               # Landing page, /api/v1/*, /api/health, /dashboard/*
│   ├── components/        # Dashboard & landing UI components
│   ├── db/                # Drizzle schema and Neon client
│   └── lib/               # Detection, policy, investigator, redaction, rate-limit
├── SECURITY.md            # Security model, boundaries, and roadmap
└── public/screenshots/    # Optional walkthrough screenshots
```

---

## Testing

```bash
npm test                                    # 12 test files, 68 unit tests (Vitest)
npm run lint                                # ESLint
npm run build -w packages/sdk               # Build SDK
```

End-to-end DB verification scripts (require `.env.local` + Postgres):

- `npx tsx scripts/verify-detection.mjs`
- `npx tsx scripts/verify-approvals.mjs`
- `npx tsx scripts/verify-investigator.mjs`
- `npx tsx scripts/verify-demo.mjs`

---

## Security Summary

See [SECURITY.md](SECURITY.md) for full details. In short:

- **Protects:** SHA-256 hashed API keys, secret redaction at ingest, per-project query isolation (404-style responses), human approval gate + kill switch, Postgres per-key rate limits (`429` + `Retry-After`), and security headers.
- **Honest limitations:** AgentAudit intercepts agents that use `@agentaudit/sdk` (an agent bypassing the SDK cannot be intercepted); the SDK defaults to `failMode: "open"`; no CSP is configured yet; rule-based patterns can be evaded by obfuscation; and hosted LLM investigators may retain prompts per provider terms.
- **Roadmap:** Proxy-level network/MCP enforcement, cryptographically signed approvals, per-key scopes, and an immutable audit log.

---

Built by **Team PARALLAX**.
