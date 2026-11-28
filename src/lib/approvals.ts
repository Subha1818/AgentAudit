import { and, eq, lt } from "drizzle-orm";
import { db } from "@/db";
import { approvals } from "@/db/schema";

/**
 * Marks any pending approvals for a project whose expiresAt has passed as expired.
 */
export async function expireStaleApprovals(projectId: string): Promise<void> {
  await db
    .update(approvals)
    .set({ status: "expired", decidedAt: new Date() })
    .where(
      and(
        eq(approvals.projectId, projectId),
        eq(approvals.status, "pending"),
        lt(approvals.expiresAt, new Date())
      )
    );
}
