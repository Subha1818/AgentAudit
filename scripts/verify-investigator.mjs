import path from "node:path";
import { config as loadEnv } from "dotenv";

loadEnv({ path: path.resolve(process.cwd(), ".env.local") });
loadEnv({ path: path.resolve(process.cwd(), ".env") });

async function investigateLatestForAgent(agentName, label) {
  const { and, desc, eq } = await import("drizzle-orm");
  const { db } = await import("../src/db/index.ts");
  const { approvals, incidents, runs } = await import("../src/db/schema.ts");
  const { investigateIncident } = await import(
    "../src/lib/investigator/investigate.ts"
  );

  let rows;
  if (agentName === "demo-agent-injection") {
    // Prefer an injection run where send_email was denied
    rows = await db
      .select({
        id: incidents.id,
        projectId: incidents.projectId,
        type: incidents.type,
        severity: incidents.severity,
        title: incidents.title,
        agentName: runs.agentName,
      })
      .from(incidents)
      .innerJoin(runs, eq(incidents.runId, runs.id))
      .innerJoin(approvals, eq(approvals.runId, runs.id))
      .where(
        and(
          eq(runs.agentName, agentName),
          eq(approvals.status, "denied")
        )
      )
      .orderBy(desc(incidents.createdAt))
      .limit(1);
  }

  if (!rows || rows.length === 0) {
    rows = await db
      .select({
        id: incidents.id,
        projectId: incidents.projectId,
        type: incidents.type,
        severity: incidents.severity,
        title: incidents.title,
        agentName: runs.agentName,
      })
      .from(incidents)
      .innerJoin(runs, eq(incidents.runId, runs.id))
      .where(eq(runs.agentName, agentName))
      .orderBy(desc(incidents.createdAt))
      .limit(1);
  }

  const target = rows[0];
  if (!target) {
    console.log(`\n[${label}] No incident found for ${agentName} — skipping.`);
    return;
  }

  console.log(
    `\n=== [${label}] Investigating incident ${target.id} (${target.type} / ${target.severity}) for ${target.agentName} ===`
  );

  // Clear aiGeneratedAt so verify script runs fresh
  await db
    .update(incidents)
    .set({ aiGeneratedAt: null })
    .where(eq(incidents.id, target.id));

  const res = await investigateIncident(target.id, target.projectId);
  console.log("Model used:", res.model);
  console.log("Rate limited:", res.rateLimited);
  console.log("Facts:", JSON.stringify(res.analysis.facts, null, 2));
  console.log("Analysis JSON:\n", JSON.stringify(res.analysis, null, 2));
}

async function main() {
  await investigateLatestForAgent("demo-agent-injection", "A: Injection (Denied)");
  await investigateLatestForAgent("demo-agent-approval-ok", "B: Approval OK");
}

main().catch((err) => {
  console.error("verify-investigator failed:", err);
  process.exit(1);
});
