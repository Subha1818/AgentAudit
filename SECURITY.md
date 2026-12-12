# Security Model

AgentAudit provides observability, rule-based detection, and human-in-the-loop approval gates for AI agent runs. This document describes what the current architecture protects, what it does **not** protect, and what is on the roadmap.

## What AgentAudit Protects

- **Hashed API keys**: API keys (`aa_live_*`) are SHA-256 hashed before storage; plaintext keys are shown only once at creation and never stored or logged.
- **Secret redaction at ingest**: Event inputs, outputs, and approval payloads are deep-walked and masked before persistence (`aa_live_`, `sk-`, `AIza`, `ghp_`, `github_pat_`, `xox[baprs]-`, `AKIA`, `Bearer` tokens, PEM private keys, JWT-shaped strings, connection strings with embedded credentials, and sensitive field names such as `password`, `secret`, `token`, `api_key`). Strings over 10,000 characters are truncated.
- **Per-project isolation**: Dashboard routes, server actions, and `/api/v1/*` endpoints scope queries to the authenticated user's owned project or the API key's project, returning uniform `404` / `"Not found"` responses for unauthorized or cross-project IDs.
- **Approval gate & kill switch**: Tools matching configured policies or context-escalation rules (e.g., outbound actions after sensitive data access or prompt injection) pause for human approval or block before execution. Runs marked `killed` stop further SDK tool/LLM calls.
- **Abuse & rate limits**: Postgres-backed per-key rate limits (`300/min` ingest, `300/min` guard, `600/min` approval polling) with `429` + `Retry-After`, a `5,000` events-per-run cap, a `20` active pending-approvals-per-project cap, and a `1 MB` ingest body limit.
- **Transport & response hygiene**: Standard security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, `Strict-Transport-Security`), server-only environment variables (no `NEXT_PUBLIC_` secrets), and generic `500` API error responses with request IDs.

## What AgentAudit Does NOT Protect

- **SDK bypass**: Enforcement happens inside `@agentaudit/sdk`. An agent or subprocess that calls tools or external APIs directly without wrapping them in `run.tool()` cannot be intercepted or killed.
- **Fail-open default**: The SDK defaults to `failMode: "open"` so telemetry or network outages do not break agent execution. Environments requiring strict enforcement must set `failMode: "closed"`.
- **No Content-Security-Policy (CSP) yet**: Standard headers are enabled, but a strict CSP is not yet configured.
- **Shared-database demo mode**: If local development and a deployed instance point to the same Postgres database, runs, incidents, and "Reset demo data" affect both environments. Use separate database branches for dev and production.
- **Third-party LLM prompt retention**: When using hosted/free-tier LLM providers for the AI investigator, trace snippets sent for analysis may be retained or logged by the provider under their terms.
- **Rule-based detection evasion**: Static regex/pattern rules for prompt injection, sensitive paths, and tool names can be bypassed by obfuscated payloads, encoding, or novel tool naming.

## Roadmap

- **Proxy-level enforcement**: Network/MCP proxy mode so tool and outbound HTTP calls are intercepted outside the agent process.
- **Signed approvals**: Cryptographically signed approval tokens verified before sensitive tool execution.
- **Per-key scopes**: Separate read, ingest, and guard scopes for API keys instead of full project-level key access.
- **Immutable audit log**: Append-only audit trail for policy changes, key lifecycle events, and approval decisions.
