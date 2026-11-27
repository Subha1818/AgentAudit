import crypto from "crypto";

const apiKey = process.env.AGENTAUDIT_API_KEY;
const baseUrl = (process.env.AGENTAUDIT_URL || "http://localhost:3000").replace(
  /\/+$/,
  ""
);

if (!apiKey) {
  console.error(
    "Error: AGENTAUDIT_API_KEY environment variable is required.\n" +
      "Create an API key in /dashboard/settings and pass it via AGENTAUDIT_API_KEY."
  );
  process.exit(1);
}

const runId = crypto.randomUUID();
const startTime = new Date();

const payload = {
  runId,
  agentName: "ResearchAssistant-Agent",
  metadata: {
    environment: "development",
    version: "1.0.0",
  },
  events: [
    {
      id: "evt_01_start",
      type: "run_start",
      name: "agent_run_start",
      input: { goal: "Find recent AI agent observability benchmarks" },
      timestamp: new Date(startTime.getTime()).toISOString(),
    },
    {
      id: "evt_02_llm_plan",
      type: "llm_call",
      name: "plan_search",
      model: "gpt-4o-mini",
      input: { messages: [{ role: "user", content: "Plan web search query" }] },
      output: { query: "AI agent observability benchmarks 2026" },
      durationMs: 620,
      tokensIn: 420,
      tokensOut: 85,
      timestamp: new Date(startTime.getTime() + 650).toISOString(),
    },
    {
      id: "evt_03_tool_search",
      type: "tool_call",
      name: "search_web",
      input: {
        query: "AI agent observability benchmarks 2026",
        notes: "using key sk-test1234567890abcdefghij for search",
      },
      output: { resultsCount: 5, topSource: "arxiv.org" },
      durationMs: 410,
      timestamp: new Date(startTime.getTime() + 1100).toISOString(),
    },
    {
      id: "evt_04_llm_summary",
      type: "llm_call",
      name: "summarize_results",
      model: "gpt-4o-mini",
      input: { snippets: 5 },
      output: { summary: "Compiled 5 benchmark references." },
      durationMs: 780,
      tokensIn: 810,
      tokensOut: 190,
      timestamp: new Date(startTime.getTime() + 1900).toISOString(),
    },
    {
      id: "evt_05_end",
      type: "run_end",
      name: "agent_run_end",
      status: "success",
      output: { answer: "Summary completed successfully." },
      durationMs: 1950,
      timestamp: new Date(startTime.getTime() + 2000).toISOString(),
    },
  ],
};

async function sendIngest(attemptLabel) {
  const response = await fetch(`${baseUrl}/api/v1/ingest`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify(payload),
  });

  const data = await response.json();
  console.log(`[${attemptLabel}] HTTP ${response.status}:`, data);

  if (!response.ok) {
    process.exit(1);
  }
  return data;
}

async function main() {
  console.log(`Testing ingest against ${baseUrl}/api/v1/ingest`);
  console.log(`Run ID: ${runId}\n`);

  const first = await sendIngest("Attempt 1 (initial)");
  const second = await sendIngest("Attempt 2 (idempotency check)");

  if (first.accepted !== 5 || first.duplicates !== 0) {
    console.error("Unexpected counts on first attempt:", first);
    process.exit(1);
  }
  if (second.accepted !== 0 || second.duplicates !== 5) {
    console.error("Unexpected counts on second attempt:", second);
    process.exit(1);
  }

  console.log("\nIdempotency verified! Inspect the run at:");
  console.log(`${baseUrl}/dashboard/runs/${runId}`);
}

main().catch((err) => {
  console.error("Test ingest failed:", err);
  process.exit(1);
});
