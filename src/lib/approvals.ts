import { cache } from "react";
import { and, eq, lt } from "drizzle-orm";
import { db } from "@/db";
import { approvals } from "@/db/schema";

/**
 * Marks any pending approvals for a project whose expiresAt has passed as expired.
 * Wrapped in React cache() so layout and page only run this query once per request.
 */
export const expireStaleApprovals = cache(async (projectId: string): Promise<void> => {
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
});
