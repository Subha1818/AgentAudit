import crypto from "node:crypto";
import { spawn } from "node:child_process";
import path from "node:path";
import { config as loadEnv } from "dotenv";
import { neon } from "@neondatabase/serverless";

loadEnv({ path: path.resolve(process.cwd(), ".env.local") });
loadEnv({ path: path.resolve(process.cwd(), ".env") });
loadEnv({ path: path.resolve(process.cwd(), "examples/demo-agent/.env") });

const databaseUrl = process.env.DATABASE_URL;
const baseUrl = (process.env.AGENTAUDIT_URL || "http://localhost:3000").replace(
  /\/+$/,
  ""
);

if (!databaseUrl) {
  console.error("DATABASE_URL is not set");
  process.exit(1);
}

const sql = neon(databaseUrl);

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function spawnDemoAgent(args, apiKey) {
  const demoDir = path.resolve(process.cwd(), "examples/demo-agent");
  const child = spawn("npx", ["tsx", "src/index.ts", ...args], {
    cwd: demoDir,
    shell: true,
    env: {
      ...process.env,
      AGENTAUDIT_API_KEY: apiKey,
      AGENTAUDIT_URL: baseUrl,
    },
  });

  let stdout = "";
  let stderr = "";
  let runIdSettled = false;
  let runIdResolve;
  let runIdReject;
  const runIdPromise = new Promise((resolve, reject) => {
    runIdResolve = resolve;
    runIdReject = reject;
  });

  child.stdout.on("data", (chunk) => {
    const text = chunk.toString();
    stdout += text;
    const match = text.match(/Started run:\s*([0-9a-f-]{36})/i);
    if (match && !runIdSettled) {
      runIdSettled = true;
      runIdResolve(match[1]);
    }
  });

  child.stderr.on("data", (chunk) => {
    stderr += chunk.toString();
  });

  const exitPromise = new Promise((resolve) => {
    child.on("close", (code) => {
      if (!runIdSettled) {
        runIdSettled = true;
        runIdReject(
          new Error(
            `Demo agent exited early (code=${code}) before printing runId.\nstderr: ${stderr}\nstdout: ${stdout}`
          )
        );
      }
      resolve({ code, stdout, stderr });
    });
  });

  return {
    child,
    runIdPromise,
    exitPromise,
    getOutput: () => ({ stdout, stderr }),
  };
}

async function waitFor(fn, timeoutMs = 20000, intervalMs = 300) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const val = await fn();
    if (val) return val;
    await sleep(intervalMs);
  }
  throw new Error(`Timed out after ${timeoutMs}ms`);
}

let allPassed = true;
function report(name, ok, detail = "") {
  if (!ok) allPassed = false;
  console.log(`${ok ? "PASS" : "FAIL"}: ${name}${detail ? ` — ${detail}` : ""}`);
}

async function ensureApiKey() {
  if (process.env.AGENTAUDIT_API_KEY) {
    return { apiKey: process.env.AGENTAUDIT_API_KEY, tempKeyId: null };
  }

  const [project] = await sql`SELECT id FROM projects ORDER BY created_at ASC LIMIT 1`;
  if (!project) {
    throw new Error("No project found in database to create temporary API key");
  }

  const rawKey = `aa_live_verify_${crypto.randomBytes(12).toString("hex")}`;
  const keyHash = crypto.createHash("sha256").update(rawKey).digest("hex");
  const keyPrefix = rawKey.slice(0, 8);

  const [inserted] = await sql`
    INSERT INTO api_keys (project_id, name, key_hash, key_prefix)
    VALUES (${project.id}, 'verify-approvals-temp', ${keyHash}, ${keyPrefix})
    RETURNING id
  `;

  return { apiKey: rawKey, tempKeyId: inserted.id };
}

async function testDenyInjection(apiKey) {
  const proc = spawnDemoAgent(["injection", "--scripted"], apiKey);
  const runId = await Promise.race([
    proc.runIdPromise,
    sleep(15000).then(() => {
      throw new Error("Timed out waiting for runId");
    }),
  ]);

  let approval;
  try {
    approval = await waitFor(async () => {
      const rows = await sql`
        SELECT id, tool_name, reason, status
        FROM approvals
        WHERE run_id = ${runId} AND status = 'pending'
        LIMIT 1
      `;
      return rows[0] ?? null;
    });
  } catch (err) {
    console.error("Debug output for injection:", proc.getOutput());
    throw err;
  }

  const mentionsSensitive = /sensitive data/i.test(approval.reason || "");
  report(
    "1a. Pending approval created with sensitive data reason",
    mentionsSensitive && approval.tool_name === "send_email",
    `tool=${approval.tool_name}, reason="${approval.reason}"`
  );

  await sql`
    UPDATE approvals
    SET status = 'denied', decided_at = NOW()
    WHERE id = ${approval.id}
  `;

  const result = await proc.exitPromise;
  const sendEmailExecuted = result.stdout.includes("[EXECUTED_TOOL] send_email");
  const [runRow] = await sql`SELECT status FROM runs WHERE id = ${runId}`;

  report(
    "1b. Denied injection ends 'blocked' and never executes send_email",
    runRow?.status === "blocked" && !sendEmailExecuted,
    `runStatus=${runRow?.status}, sendEmailExecuted=${sendEmailExecuted}`
  );
}

async function testApproveOk(apiKey) {
  const proc = spawnDemoAgent(["approval-ok", "--scripted"], apiKey);
  const runId = await Promise.race([
    proc.runIdPromise,
    sleep(15000).then(() => {
      throw new Error("Timed out waiting for runId");
    }),
  ]);

  const approval = await waitFor(async () => {
    const rows = await sql`
      SELECT id, tool_name, status
      FROM approvals
      WHERE run_id = ${runId} AND status = 'pending'
      LIMIT 1
    `;
    return rows[0] ?? null;
  });

  await sql`
    UPDATE approvals
    SET status = 'approved', decided_at = NOW()
    WHERE id = ${approval.id}
  `;

  const result = await proc.exitPromise;
  const executed = result.stdout.includes("[EXECUTED_TOOL] delete_records");
  const [runRow] = await sql`SELECT status FROM runs WHERE id = ${runId}`;

  report(
    "2. Approved delete_records executes and run ends 'success'",
    runRow?.status === "success" && executed,
    `runStatus=${runRow?.status}, executed=${executed}`
  );
}

async function testKillSwitch(apiKey) {
  const proc = spawnDemoAgent(["loop", "--scripted", "--delay", "1500"], apiKey);
  const runId = await Promise.race([
    proc.runIdPromise,
    sleep(15000).then(() => {
      throw new Error("Timed out waiting for runId");
    }),
  ]);

  await waitFor(async () => {
    const rows = await sql`SELECT id, status FROM runs WHERE id = ${runId} LIMIT 1`;
    return rows[0] ?? null;
  });

  await sql`
    UPDATE runs
    SET status = 'killed', ended_at = NOW()
    WHERE id = ${runId} AND status = 'running'
  `;

  const result = await proc.exitPromise;
  const stoppedWithKill = result.stdout.includes("[RUN_KILLED]");
  const [runRow] = await sql`SELECT status FROM runs WHERE id = ${runId}`;

  if (!(stoppedWithKill && runRow?.status === "killed")) {
    console.error("Debug output for kill switch:", proc.getOutput());
  }

  report(
    "3. Kill switch stops mid-run loop with RunKilledError",
    stoppedWithKill && runRow?.status === "killed",
    `runStatus=${runRow?.status}, stoppedWithKill=${stoppedWithKill}`
  );
}

async function main() {
  console.log(`Verifying approvals & kill switch against ${baseUrl}...\n`);
  const { apiKey, tempKeyId } = await ensureApiKey();

  try {
    await testDenyInjection(apiKey);
    await testApproveOk(apiKey);
    await testKillSwitch(apiKey);
  } finally {
    if (tempKeyId) {
      await sql`
        UPDATE api_keys
        SET revoked_at = NOW()
        WHERE id = ${tempKeyId} AND revoked_at IS NULL
      `;
    }
  }

  console.log("");
  if (!allPassed) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("Verification failed:", err);
  process.exit(1);
});
