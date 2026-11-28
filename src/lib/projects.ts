import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { projects } from "@/db/schema";
import { seedDefaultPolicies } from "@/lib/policy/seed";
import { getSession } from "@/lib/session";

export async function assertProjectOwner(
  projectId: string
): Promise<{ userId: string; projectId: string }> {
  const session = await getSession();
  if (!session?.user?.id) {
    throw new Error("Unauthorized");
  }

  const [owned] = await db
    .select({ id: projects.id })
    .from(projects)
    .where(
      and(eq(projects.id, projectId), eq(projects.ownerId, session.user.id))
    )
    .limit(1);

  if (!owned) {
    throw new Error("Forbidden: project not found or not owned by user");
  }

  return { userId: session.user.id, projectId: owned.id };
}

export async function ensureUserProject(userId: string) {
  const existing = await db
    .select()
    .from(projects)
    .where(eq(projects.ownerId, userId))
    .orderBy(asc(projects.createdAt))
    .limit(1);

  if (existing.length > 0) {
    return existing[0];
  }

  const [created] = await db
    .insert(projects)
    .values({
      ownerId: userId,
      name: "My First Project",
    })
    .returning();

  if (created) {
    await seedDefaultPolicies(created.id);
  }

  return created;
}
