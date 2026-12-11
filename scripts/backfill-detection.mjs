import dotenv from "dotenv";
dotenv.config({ path: ".env.local" });

async function mergeDuplicateSensitiveDataIncidents(db, incidents, asc, eq, inArray) {
  const rows = await db
    .select()
    .from(incidents)
    .where(eq(incidents.type, "sensitive_data_access"))
    .orderBy(asc(incidents.createdAt), asc(incidents.id));

  const byRun = new Map();
  for (const row of rows) {
    const list = byRun.get(row.runId) ?? [];
    list.push(row);
    byRun.set(row.runId, list);
  }

  let mergedCount = 0;
  for (const [, list] of byRun.entries()) {
    if (list.length === 1 && list[0].dedupeKey === "sensitive_data_access") {
      continue;
    }

    const survivor = list[0];
    const combinedEvidence = [];
    const seen = new Set();
    for (const item of list) {
      for (const eid of Array.isArray(item.evidence) ? item.evidence : []) {
        if (!seen.has(eid)) {
          seen.add(eid);
          combinedEvidence.push(eid);
        }
      }
    }

    await db
      .update(incidents)
      .set({
        dedupeKey: "sensitive_data_access",
        evidence: combinedEvidence,
      })
      .where(eq(incidents.id, survivor.id));

    if (list.length > 1) {
      const duplicateIds = list.slice(1).map((r) => r.id);
      await db.delete(incidents).where(inArray(incidents.id, duplicateIds));
      mergedCount += duplicateIds.length;
    }
  }

  console.log(`Merged ${mergedCount} duplicate sensitive_data_access incident(s).`);
}

async function main() {
  const [{ asc, eq, inArray }, { db }, { incidents, runs }, { evaluateRun }] =
    await Promise.all([
      import("drizzle-orm"),
      import("../src/db/index.ts"),
      import("../src/db/schema.ts"),
      import("../src/lib/detection/index.ts"),
    ]);

  await mergeDuplicateSensitiveDataIncidents(db, incidents, asc, eq, inArray);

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
