import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { projects } from "@/db/schema";
import { seedDefaultPolicies } from "@/lib/policy/seed";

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
