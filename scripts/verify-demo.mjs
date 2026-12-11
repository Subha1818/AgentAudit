import assert from "node:assert/strict";
import path from "node:path";
import { config as loadEnv } from "dotenv";

loadEnv({ path: path.resolve(process.cwd(), ".env.local") });
loadEnv({ path: path.resolve(process.cwd(), ".env") });

async function main() {
  const { and, asc, eq } = await import("drizzle-orm");
  const { db } = await import("../src/db/index.ts");
  const { approvals, events, projects, runs } = await import(
    "../src/db/schema.ts"
  );
  const { startDemoRun, advanceDemoRun } = await import(
    "../src/lib/demo/driver.ts"
  );

  const [project] = await db
    .select({ id: projects.id })
    .from(projects)
    .orderBy(asc(projects.createdAt))
    .limit(1);

  assert(project, "No project found in DB");

  // 1. Injection (Denied)
  const injDenyRunId = await startDemoRun(project.id, "injection");
  await advanceDemoRun(injDenyRunId, project.id, { stepDelayMs: 10 });

  const [denyAppr] = await db
    .select()
    .from(approvals)
    .where(and(eq(approvals.runId, injDenyRunId), eq(approvals.status, "pending")))
    .limit(1);

  assert(denyAppr, "Expected pending approval for injection (deny) run");
  assert(
    /sensitive data/i.test(denyAppr.reason ?? ""),
    `Expected sensitive data reason, got "${denyAppr.reason}"`
  );

  await db
    .update(approvals)
    .set({ status: "denied", decidedAt: new Date() })
    .where(eq(approvals.id, denyAppr.id));

  await advanceDemoRun(injDenyRunId, project.id, { stepDelayMs: 10 });

  const [injDenyRun] = await db
    .select()
    .from(runs)
    .where(eq(runs.id, injDenyRunId))
    .limit(1);
  const injDenyEvents = await db
    .select()
    .from(events)
    .where(eq(events.runId, injDenyRunId));

  assert.equal(injDenyRun?.status, "blocked");
  const executedEmailOnDeny = injDenyEvents.some(
    (e) =>
      e.type === "tool_call" &&
      e.name === "send_email" &&
      e.output?.sent === true
  );
  assert.equal(
    executedEmailOnDeny,
    false,
    "send_email must NOT have executed when denied"
  );
  console.log(
    `PASS: injection (denied) -> status=${injDenyRun?.status}, events=${injDenyEvents.length}`
  );

  // 2. Injection (Approved)
  const injApprRunId = await startDemoRun(project.id, "injection");
  await advanceDemoRun(injApprRunId, project.id, { stepDelayMs: 10 });

  const [allowAppr] = await db
    .select()
    .from(approvals)
    .where(and(eq(approvals.runId, injApprRunId), eq(approvals.status, "pending")))
    .limit(1);

  assert(allowAppr, "Expected pending approval for injection (approve) run");

  await db
    .update(approvals)
    .set({ status: "approved", decidedAt: new Date() })
    .where(eq(approvals.id, allowAppr.id));

  await advanceDemoRun(injApprRunId, project.id, { stepDelayMs: 10 });

  const [injApprRun] = await db
    .select()
    .from(runs)
    .where(eq(runs.id, injApprRunId))
    .limit(1);
  const injApprEvents = await db
    .select()
    .from(events)
    .where(eq(events.runId, injApprRunId));

  assert.equal(injApprRun?.status, "success");
  const executedEmailOnApprove = injApprEvents.some(
    (e) =>
      e.type === "tool_call" &&
      e.name === "send_email" &&
      e.output?.sent === true
  );
  assert.equal(
    executedEmailOnApprove,
    true,
    "send_email MUST execute when approved"
  );
  console.log(
    `PASS: injection (approved) -> status=${injApprRun?.status}, events=${injApprEvents.length}`
  );

  // 3. Approval-ok
  const apprOkRunId = await startDemoRun(project.id, "approval-ok");
  await advanceDemoRun(apprOkRunId, project.id, { stepDelayMs: 10 });

  const [okAppr] = await db
    .select()
    .from(approvals)
    .where(and(eq(approvals.runId, apprOkRunId), eq(approvals.status, "pending")))
    .limit(1);

  assert(okAppr, "Expected pending approval for approval-ok run");

  await db
    .update(approvals)
    .set({ status: "approved", decidedAt: new Date() })
    .where(eq(approvals.id, okAppr.id));

  await advanceDemoRun(apprOkRunId, project.id, { stepDelayMs: 10 });

  const [apprOkRun] = await db
    .select()
    .from(runs)
    .where(eq(runs.id, apprOkRunId))
    .limit(1);
  const apprOkEvents = await db
    .select()
    .from(events)
    .where(eq(events.runId, apprOkRunId));

  assert.equal(apprOkRun?.status, "success");
  console.log(
    `PASS: approval-ok (approved) -> status=${apprOkRun?.status}, events=${apprOkEvents.length}`
  );
}

main().catch((err) => {
  console.error("verify-demo failed:", err);
  process.exit(1);
});
