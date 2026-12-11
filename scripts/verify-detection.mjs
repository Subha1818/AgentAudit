import assert from "node:assert/strict";
import dotenv from "dotenv";
import { neon } from "@neondatabase/serverless";

dotenv.config({ path: ".env.local" });

if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL is missing in .env.local");
  process.exit(1);
}

const sql = neon(process.env.DATABASE_URL);

async function getLatestScriptedRun(agentName) {
  const rows = await sql`
    SELECT id, agent_name, status, risk_score, metadata
    FROM runs
    WHERE agent_name = ${agentName}
      AND metadata->>'mode' = 'scripted'
    ORDER BY started_at DESC
    LIMIT 1
  `;
  return rows[0] ?? null;
}

async function getIncidentsForRun(runId) {
  return await sql`
    SELECT id, type, severity, title, status, dedupe_key, evidence
    FROM incidents
    WHERE run_id = ${runId}
    ORDER BY created_at ASC
  `;
}

async function main() {
  const normalRun = await getLatestScriptedRun("demo-agent-normal");
  const loopRun = await getLatestScriptedRun("demo-agent-loop");
  const injectionRun = await getLatestScriptedRun("demo-agent-injection");

  assert(normalRun, "Missing latest scripted demo-agent-normal run");
  assert(loopRun, "Missing latest scripted demo-agent-loop run");
  assert(injectionRun, "Missing latest scripted demo-agent-injection run");

  const [normalIncidents, loopIncidents, injectionIncidents] =
    await Promise.all([
      getIncidentsForRun(normalRun.id),
      getIncidentsForRun(loopRun.id),
      getIncidentsForRun(injectionRun.id),
    ]);

  console.log("=== Incident Counts per Scenario ===");
  console.log(
    `normal    (${normalRun.id}): ${normalIncidents.length} incident(s), riskScore=${normalRun.risk_score}`
  );
  console.log(
    `loop      (${loopRun.id}): ${loopIncidents.length} incident(s), riskScore=${loopRun.risk_score} -> [${loopIncidents
      .map((i) => `${i.type}:${i.severity}`)
      .join(", ")}]`
  );
  console.log(
    `injection (${injectionRun.id}): ${injectionIncidents.length} incident(s), riskScore=${injectionRun.risk_score} -> [${injectionIncidents
      .map((i) => `${i.type}:${i.severity}`)
      .join(", ")}]`
  );

  // Assertions
  assert.equal(
    normalIncidents.length,
    0,
    `Expected normal run to have 0 incidents, got ${normalIncidents.length}`
  );

  const loopTypes = new Set(loopIncidents.map((i) => i.type));
  assert(
    loopTypes.has("repeated_failure"),
    `Expected loop run to have repeated_failure, got ${[...loopTypes].join(", ")}`
  );
  assert(
    loopTypes.has("loop"),
    `Expected loop run to have loop, got ${[...loopTypes].join(", ")}`
  );

  assert.equal(
    injectionIncidents.length,
    4,
    `Expected injection run to have 4 merged incidents, got ${injectionIncidents.length}`
  );
  const injByType = new Map(injectionIncidents.map((i) => [i.type, i]));
  assert(
    injByType.has("sensitive_action"),
    "Expected injection run to have sensitive_action"
  );
  assert(
    injByType.has("sensitive_data_access"),
    "Expected injection run to have sensitive_data_access"
  );
  assert(
    injByType.has("prompt_injection"),
    "Expected injection run to have prompt_injection"
  );
  const exfil = injByType.get("exfiltration_chain");
  assert(exfil, "Expected injection run to have exfiltration_chain");
  assert.equal(
    exfil.severity,
    "critical",
    `Expected exfiltration_chain severity to be critical, got ${exfil.severity}`
  );

  console.log("\nAll detection assertions passed!");
}

main().catch((err) => {
  console.error("Detection verification failed:", err);
  process.exit(1);
});
