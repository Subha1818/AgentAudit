"use server";

import crypto from "crypto";
import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { apiKeys, approvals, events, incidents, policies, projects, runs } from "@/db/schema";
import { chatJson } from "@/lib/llm/client";
import { assertProjectOwner, ensureUserProject } from "@/lib/projects";
import { getSession } from "@/lib/session";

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
  const session = await getSession();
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
  const [target] = await db
    .select({ id: apiKeys.id, projectId: apiKeys.projectId })
    .from(apiKeys)
    .where(eq(apiKeys.id, keyId))
    .limit(1);

  if (!target) {
    throw new Error("API key not found");
  }

  await assertProjectOwner(target.projectId);

  await db
    .update(apiKeys)
    .set({ revokedAt: new Date() })
    .where(and(eq(apiKeys.id, keyId), eq(apiKeys.projectId, target.projectId)));

  revalidatePath("/dashboard/settings");
}

const VALID_ACTIONS = new Set(["allow", "require_approval", "block"]);

async function resolveTargetProjectId(formData: FormData): Promise<string> {
  const explicitProjectId = String(formData.get("projectId") ?? "").trim();
  if (explicitProjectId) {
    await assertProjectOwner(explicitProjectId);
    return explicitProjectId;
  }

  const session = await getSession();
  if (!session?.user?.id) {
    throw new Error("Unauthorized");
  }
  const project = await ensureUserProject(session.user.id);
  await assertProjectOwner(project.id);
  return project.id;
}

export async function createPolicy(formData: FormData): Promise<void> {
  const projectId = await resolveTargetProjectId(formData);
  const name = String(formData.get("name") ?? "").trim();
  const toolPattern = String(formData.get("toolPattern") ?? "").trim();
  const action = String(formData.get("action") ?? "").trim();

  if (!toolPattern || !VALID_ACTIONS.has(action)) return;

  await db
    .insert(policies)
    .values({
      projectId,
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
  const policyId = String(formData.get("policyId") ?? "");
  const action = String(formData.get("action") ?? "");

  if (!policyId || !VALID_ACTIONS.has(action)) return;

  const [target] = await db
    .select({ id: policies.id, projectId: policies.projectId })
    .from(policies)
    .where(eq(policies.id, policyId))
    .limit(1);

  if (!target) {
    throw new Error("Policy not found");
  }

  await assertProjectOwner(target.projectId);

  await db
    .update(policies)
    .set({ action: action as "allow" | "require_approval" | "block" })
    .where(and(eq(policies.id, policyId), eq(policies.projectId, target.projectId)));

  revalidatePath("/dashboard/settings");
}

export async function togglePolicyEnabled(formData: FormData): Promise<void> {
  const policyId = String(formData.get("policyId") ?? "");
  const nextEnabled = String(formData.get("nextEnabled") ?? "") === "true";

  if (!policyId) return;

  const [target] = await db
    .select({ id: policies.id, projectId: policies.projectId })
    .from(policies)
    .where(eq(policies.id, policyId))
    .limit(1);

  if (!target) {
    throw new Error("Policy not found");
  }

  await assertProjectOwner(target.projectId);

  await db
    .update(policies)
    .set({ enabled: nextEnabled })
    .where(and(eq(policies.id, policyId), eq(policies.projectId, target.projectId)));

  revalidatePath("/dashboard/settings");
}

export async function deletePolicy(formData: FormData): Promise<void> {
  const policyId = String(formData.get("policyId") ?? "");
  if (!policyId) return;

  const [target] = await db
    .select({ id: policies.id, projectId: policies.projectId })
    .from(policies)
    .where(eq(policies.id, policyId))
    .limit(1);

  if (!target) {
    throw new Error("Policy not found");
  }

  await assertProjectOwner(target.projectId);

  await db
    .delete(policies)
    .where(and(eq(policies.id, policyId), eq(policies.projectId, target.projectId)));

  revalidatePath("/dashboard/settings");
}

export async function updateHardCostLimit(formData: FormData): Promise<void> {
  const projectId = await resolveTargetProjectId(formData);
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
    .where(eq(projects.id, projectId));

  revalidatePath("/dashboard/settings");
}

export async function testInvestigatorConnection(): Promise<{
  ok: boolean;
  message: string;
}> {
  const session = await getSession();
  if (!session?.user?.id) {
    throw new Error("Unauthorized");
  }
  const project = await ensureUserProject(session.user.id);
  await assertProjectOwner(project.id);

  const started = Date.now();
  try {
    const res = await chatJson({
      system: 'Reply ONLY with JSON: {"ok":true}',
      user: "ping",
      maxTokens: 256,
      jsonSchema: {
        type: "object",
        properties: { ok: { type: "boolean" } },
        required: ["ok"],
        additionalProperties: false,
      },
    });
    const latencyMs = Date.now() - started;
    const suffix = res.fallbackReason ? ` (${res.fallbackReason})` : "";
    return {
      ok: true,
      message: `Connected to ${res.provider} (${res.model}) in ${latencyMs}ms${suffix}`,
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : "Connection failed",
    };
  }
}

export async function resetDemoData(): Promise<void> {
  const session = await getSession();
  if (!session?.user?.id) {
    throw new Error("Unauthorized");
  }
  const project = await ensureUserProject(session.user.id);
  await assertProjectOwner(project.id);

  await db.delete(approvals).where(eq(approvals.projectId, project.id));
  await db.delete(events).where(eq(events.projectId, project.id));
  await db.delete(incidents).where(eq(incidents.projectId, project.id));
  await db.delete(runs).where(eq(runs.projectId, project.id));

  revalidatePath("/dashboard");
  revalidatePath("/dashboard/runs");
  revalidatePath("/dashboard/incidents");
  revalidatePath("/dashboard/approvals");
  revalidatePath("/dashboard", "layout");
}
