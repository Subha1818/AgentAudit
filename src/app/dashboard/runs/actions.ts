"use server";

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { and, eq, gte, sql } from "drizzle-orm";
import { db } from "@/db";
import { runs } from "@/db/schema";
import { advanceDemoRun, startDemoRun } from "@/lib/demo/driver";
import { getDemoScenario } from "@/lib/demo/scenarios";
import { assertProjectOwner } from "@/lib/projects";
import { getProject, getSession } from "@/lib/session";

export async function startDemoAction(
  scenarioId: string,
  explicitProjectId?: string
): Promise<{ runId: string }> {
  const scenario = getDemoScenario(scenarioId);
  if (!scenario) {
    throw new Error(`Unknown scenario: ${scenarioId}`);
  }

  let projectId: string;
  if (explicitProjectId) {
    await assertProjectOwner(explicitProjectId);
    projectId = explicitProjectId;
  } else {
    const session = await getSession();
    if (!session?.user?.id) {
      throw new Error("Unauthorized");
    }
    const project = await getProject(session.user.id);
    await assertProjectOwner(project.id);
    projectId = project.id;
  }

  const tenSecondsAgo = new Date(Date.now() - 10_000);

  const [[runningRow], [recentRow]] = await Promise.all([
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(runs)
      .where(
        and(
          eq(runs.projectId, projectId),
          eq(runs.status, "running"),
          sql`${runs.metadata}->>'source' = 'dashboard'`
        )
      ),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(runs)
      .where(
        and(
          eq(runs.projectId, projectId),
          gte(runs.startedAt, tenSecondsAgo),
          sql`${runs.metadata}->>'source' = 'dashboard'`
        )
      ),
  ]);

  if ((runningRow?.count ?? 0) >= 3) {
    throw new Error(
      "Too many demo runs already in progress (max 3 running at once)."
    );
  }

  if ((recentRow?.count ?? 0) >= 5) {
    throw new Error(
      "Rate limit reached: max 5 demo runs can be started within 10 seconds."
    );
  }

  const runId = await startDemoRun(projectId, scenario.id);

  try {
    after(async () => {
      try {
        await advanceDemoRun(runId, projectId);
      } catch (err) {
        console.error("Background demo advance failed:", err);
      }
    });
  } catch {
    // Ignore outside Next.js request context (e.g. unit tests)
  }

  revalidatePath("/dashboard/runs");
  revalidatePath("/dashboard");

  return { runId };
}
