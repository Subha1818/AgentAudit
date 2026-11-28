"use server";

import crypto from "crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { auth } from "@/auth";
import { db } from "@/db";
import { apiKeys, policies, projects } from "@/db/schema";
import { ensureUserProject } from "@/lib/projects";
import { getProject, getSession } from "@/lib/session";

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

const VALID_ACTIONS = new Set(["allow", "require_approval", "block"]);

export async function createPolicy(formData: FormData): Promise<void> {
  const session = await getSession();
  if (!session?.user?.id) redirect("/");

  const project = await getProject(session.user.id);
  const name = String(formData.get("name") ?? "").trim();
  const toolPattern = String(formData.get("toolPattern") ?? "").trim();
  const action = String(formData.get("action") ?? "").trim();

  if (!toolPattern || !VALID_ACTIONS.has(action)) return;

  await db
    .insert(policies)
    .values({
      projectId: project.id,
      name: name || `Policy for ${toolPattern}`,
      toolPattern,
      action: action as "allow" | "require_approval" | "block",
      enabled: true,
    })
    .onConflictDoUpdate({
      target: [policies.projectId, policies.toolPattern],
      set: {
        name: name || `Policy for ${toolPattern}`,
        action: action as "allow" | "require_approval" | "block",
        enabled: true,
      },
    });

  revalidatePath("/dashboard/settings");
}

export async function updatePolicyAction(formData: FormData): Promise<void> {
  const session = await getSession();
  if (!session?.user?.id) redirect("/");

  const project = await getProject(session.user.id);
  const policyId = String(formData.get("policyId") ?? "");
  const action = String(formData.get("action") ?? "");

  if (!policyId || !VALID_ACTIONS.has(action)) return;

  await db
    .update(policies)
    .set({ action: action as "allow" | "require_approval" | "block" })
    .where(and(eq(policies.id, policyId), eq(policies.projectId, project.id)));

  revalidatePath("/dashboard/settings");
}

export async function togglePolicyEnabled(formData: FormData): Promise<void> {
  const session = await getSession();
  if (!session?.user?.id) redirect("/");

  const project = await getProject(session.user.id);
  const policyId = String(formData.get("policyId") ?? "");
  const nextEnabled = String(formData.get("nextEnabled") ?? "") === "true";

  if (!policyId) return;

  await db
    .update(policies)
    .set({ enabled: nextEnabled })
    .where(and(eq(policies.id, policyId), eq(policies.projectId, project.id)));

  revalidatePath("/dashboard/settings");
}

export async function deletePolicy(formData: FormData): Promise<void> {
  const session = await getSession();
  if (!session?.user?.id) redirect("/");

  const project = await getProject(session.user.id);
  const policyId = String(formData.get("policyId") ?? "");
  if (!policyId) return;

  await db
    .delete(policies)
    .where(and(eq(policies.id, policyId), eq(policies.projectId, project.id)));

  revalidatePath("/dashboard/settings");
}

export async function updateHardCostLimit(formData: FormData): Promise<void> {
  const session = await getSession();
  if (!session?.user?.id) redirect("/");

  const project = await getProject(session.user.id);
  const rawLimit = String(formData.get("hardCostLimitUsd") ?? "").trim();

  let nextLimit: string | null = null;
  if (rawLimit !== "") {
    const parsed = Number(rawLimit);
    if (!Number.isFinite(parsed) || parsed < 0) return;
    nextLimit = parsed.toFixed(6);
  }

  await db
    .update(projects)
    .set({ hardCostLimitUsd: nextLimit })
    .where(eq(projects.id, project.id));

  revalidatePath("/dashboard/settings");
}
