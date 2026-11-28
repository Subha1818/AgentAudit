import path from "node:path";
import { config as loadEnv } from "dotenv";

loadEnv({ path: path.resolve(process.cwd(), ".env.local") });
loadEnv({ path: path.resolve(process.cwd(), ".env") });

async function main() {
  const { desc, eq } = await import("drizzle-orm");
  const { db } = await import("../src/db/index.ts");
  const { incidents, runs } = await import("../src/db/schema.ts");
  const { investigateIncident } = await import(
    "../src/lib/investigator/investigate.ts"
  );

  // Find latest incident from an injection run, or latest critical incident
  const rows = await db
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
    .where(eq(runs.agentName, "demo-agent-injection"))
    .orderBy(desc(incidents.createdAt))
    .limit(1);

  const target = rows[0];
  if (!target) {
    console.error("No demo-agent-injection incident found in DB.");
    process.exit(1);
  }

  console.log(
    `Investigating incident ${target.id} (${target.type} / ${target.severity}) for ${target.agentName}...`
  );

  // Clear aiGeneratedAt so verify script runs fresh
  await db
    .update(incidents)
    .set({ aiGeneratedAt: null })
    .where(eq(incidents.id, target.id));

  const res = await investigateIncident(target.id, target.projectId);
  console.log("\nModel used:", res.model);
  console.log("Rate limited:", res.rateLimited);
  console.log("Analysis JSON:\n", JSON.stringify(res.analysis, null, 2));
}

main().catch((err) => {
  console.error("verify-investigator failed:", err);
  process.exit(1);
});
