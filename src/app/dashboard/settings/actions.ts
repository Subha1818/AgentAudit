"use server";

import crypto from "crypto";
import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { auth } from "@/auth";
import { db } from "@/db";
import { apiKeys, projects } from "@/db/schema";
import { ensureUserProject } from "@/lib/projects";

export interface CreatedApiKeyResult {
  id: string;
  name: string;
  keyPrefix: string;
  createdAt: Date;
  fullKey: string;
}

export async function createApiKey(
  rawName: string
): Promise<CreatedApiKeyResult> {
  const session = await auth();
  if (!session?.user?.id) {
    throw new Error("Unauthorized");
  }

  const name = rawName.trim() || "Default API Key";
  const project = await ensureUserProject(session.user.id);

  // Generate "aa_live_" + 32 random hex chars
  const randomChars = crypto.randomBytes(16).toString("hex");
  const fullKey = `aa_live_${randomChars}`;
  const keyHash = crypto.createHash("sha256").update(fullKey).digest("hex");
  const keyPrefix = fullKey.slice(0, 8);

  const [created] = await db
    .insert(apiKeys)
    .values({
      projectId: project.id,
      name,
      keyHash,
      keyPrefix,
    })
    .returning({
      id: apiKeys.id,
      name: apiKeys.name,
      keyPrefix: apiKeys.keyPrefix,
      createdAt: apiKeys.createdAt,
    });

  revalidatePath("/dashboard/settings");

  return {
    ...created,
    fullKey,
  };
}

export async function revokeApiKey(keyId: string): Promise<void> {
  const session = await auth();
  if (!session?.user?.id) {
    throw new Error("Unauthorized");
  }

  const userProjects = await db
    .select({ id: projects.id })
    .from(projects)
    .where(eq(projects.ownerId, session.user.id));

  const projectIds = userProjects.map((p) => p.id);
  if (projectIds.length === 0) {
    throw new Error("Project not found");
  }

  // Ensure the key belongs to one of the user's projects
  const [target] = await db
    .select({ id: apiKeys.id, projectId: apiKeys.projectId })
    .from(apiKeys)
    .where(eq(apiKeys.id, keyId))
    .limit(1);

  if (!target || !projectIds.includes(target.projectId)) {
    throw new Error("API key not found");
  }

  await db
    .update(apiKeys)
    .set({ revokedAt: new Date() })
    .where(and(eq(apiKeys.id, keyId), eq(apiKeys.projectId, target.projectId)));

  revalidatePath("/dashboard/settings");
}
