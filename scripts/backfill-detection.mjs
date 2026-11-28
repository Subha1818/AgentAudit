import dotenv from "dotenv";
dotenv.config({ path: ".env.local" });

async function main() {
  const [{ asc }, { db }, { runs }, { evaluateRun }] = await Promise.all([
    import("drizzle-orm"),
    import("../src/db/index.ts"),
    import("../src/db/schema.ts"),
    import("../src/lib/detection/index.ts"),
  ]);

  const allRuns = await db
    .select({
      id: runs.id,
      projectId: runs.projectId,
      agentName: runs.agentName,
    })
    .from(runs)
    .orderBy(asc(runs.startedAt));

  console.log(`Found ${allRuns.length} existing run(s) to evaluate.`);

  for (const run of allRuns) {
    const res = await evaluateRun(run.id, run.projectId);
    console.log(
      `Evaluated ${run.agentName} (${run.id}) -> riskScore=${res.runRiskScore}, findings=${res.findingsCount}`
    );
  }

  console.log("Backfill complete.");
}

main().catch((err) => {
  console.error("Backfill failed:", err);
  process.exit(1);
});
