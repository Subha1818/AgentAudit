import { redirect } from "next/navigation";
import { desc, eq } from "drizzle-orm";
import { Settings, Shield } from "lucide-react";
import { auth } from "@/auth";
import { db } from "@/db";
import { apiKeys } from "@/db/schema";
import { ensureUserProject } from "@/lib/projects";
import { ApiKeysManager } from "@/components/api-keys-manager";

export default async function SettingsPage() {
  const session = await auth();
  if (!session?.user?.id) {
    redirect("/");
  }

  const project = await ensureUserProject(session.user.id);

  const keys = await db
    .select({
      id: apiKeys.id,
      name: apiKeys.name,
      keyPrefix: apiKeys.keyPrefix,
      lastUsedAt: apiKeys.lastUsedAt,
      revokedAt: apiKeys.revokedAt,
      createdAt: apiKeys.createdAt,
    })
    .from(apiKeys)
    .where(eq(apiKeys.projectId, project.id))
    .orderBy(desc(apiKeys.createdAt));

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-foreground">
          <Settings className="h-6 w-6 text-neutral-400" /> Settings
        </h1>
        <p className="text-sm text-muted-foreground">
          Manage workspace preferences, safety rules, and SDK API keys.
        </p>
      </div>

      <div className="space-y-4">
        <ApiKeysManager initialKeys={keys} projectName={project.name} />

        <div className="rounded-xl border border-border bg-card p-6">
          <h2 className="flex items-center gap-2 text-base font-semibold text-foreground">
            <Shield className="h-4 w-4 text-neutral-300" /> Safety &amp;
            Guardrails
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Global halt triggers and human-in-the-loop policies.
          </p>
          <div className="mt-4 space-y-2 text-xs text-neutral-300">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                defaultChecked
                className="rounded border-neutral-700"
              />
              <span>
                Halt execution automatically when tool error count exceeds 5
              </span>
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                defaultChecked
                className="rounded border-neutral-700"
              />
              <span>
                Require manual approval for external network requests &amp; bash
                commands
              </span>
            </label>
          </div>
        </div>
      </div>
    </div>
  );
}
