import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { asc, desc, eq } from "drizzle-orm";
import { Settings, Shield, Trash2, Plus, DollarSign } from "lucide-react";
import { db } from "@/db";
import { apiKeys, policies } from "@/db/schema";
import { getProject, getSession } from "@/lib/session";
import { getInvestigatorDisplayConfig } from "@/lib/llm/client";
import { ApiKeysManager } from "@/components/api-keys-manager";
import { IntegrationCard } from "@/components/integration-card";
import { InvestigatorSettings } from "@/components/investigator-settings";
import { SubmitButton } from "@/components/submit-button";
import {
  createPolicy,
  deletePolicy,
  togglePolicyEnabled,
  updateHardCostLimit,
  updatePolicyAction,
} from "./actions";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const session = await getSession();
  if (!session?.user?.id) {
    redirect("/");
  }

  const project = await getProject(session.user.id);
  const investigatorCfg = getInvestigatorDisplayConfig();
  const hdrs = await headers();
  const host = hdrs.get("x-forwarded-host") ?? hdrs.get("host") ?? "127.0.0.1:3000";
  const proto = hdrs.get("x-forwarded-proto") ?? (host.startsWith("127.0.0.1") ? "http" : "https");
  const requestOrigin = `${proto}://${host}`;

  const [keys, projectPolicies] = await Promise.all([
    db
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
      .orderBy(desc(apiKeys.createdAt)),
    db
      .select()
      .from(policies)
      .where(eq(policies.projectId, project.id))
      .orderBy(asc(policies.toolPattern)),
  ]);

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-foreground">
          <Settings className="h-6 w-6 text-neutral-400" /> Settings
        </h1>
        <p className="text-sm text-muted-foreground">
          Manage workspace preferences, safety policies, cost limits, and SDK
          API keys.
        </p>
      </div>

      <div className="space-y-6">
        <ApiKeysManager initialKeys={keys} projectName={project.name} />

        <IntegrationCard origin={requestOrigin} />

        {/* Policies Section */}
        <div className="rounded-xl border border-border bg-card p-6 space-y-5">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold text-foreground">
              <Shield className="h-4 w-4 text-neutral-300" /> Policies
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Tool-level runtime guardrails. Exact tool names take precedence
              over{" "}
              <code className="rounded bg-neutral-900 px-1 py-0.5 font-mono text-neutral-300">
                *
              </code>{" "}
              wildcards; block overrides require_approval on ties.
            </p>
          </div>

          {/* Add Policy Form */}
          <form
            action={createPolicy}
            className="grid gap-3 rounded-lg border border-neutral-800 bg-neutral-950/60 p-4 sm:grid-cols-[1fr_1fr_170px_auto] sm:items-end"
          >
            <div>
              <label className="block text-[11px] font-medium text-muted-foreground mb-1">
                Policy Name
              </label>
              <input
                name="name"
                placeholder="e.g. Block shell execution"
                className="w-full rounded-md border border-neutral-800 bg-neutral-900 px-3 py-1.5 text-xs text-foreground placeholder:text-neutral-500 focus:border-neutral-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-muted-foreground mb-1">
                Tool Pattern
              </label>
              <input
                name="toolPattern"
                required
                placeholder="e.g. delete_* or send_email"
                className="w-full rounded-md border border-neutral-800 bg-neutral-900 px-3 py-1.5 font-mono text-xs text-foreground placeholder:text-neutral-500 focus:border-neutral-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-muted-foreground mb-1">
                Action
              </label>
              <select
                name="action"
                defaultValue="require_approval"
                className="w-full rounded-md border border-neutral-800 bg-neutral-900 px-2.5 py-1.5 text-xs text-foreground focus:border-neutral-600 focus:outline-none"
              >
                <option value="allow">allow</option>
                <option value="require_approval">require_approval</option>
                <option value="block">block</option>
              </select>
            </div>
            <SubmitButton size="sm" className="h-8" pendingText="Adding...">
              <Plus className="mr-1 h-3.5 w-3.5" /> Add
            </SubmitButton>
          </form>

          {/* Policies Table */}
          {projectPolicies.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              No policies configured yet.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-border">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-border bg-neutral-900/50 text-muted-foreground">
                    <th className="px-3 py-2.5 font-medium">Pattern</th>
                    <th className="px-3 py-2.5 font-medium">Name</th>
                    <th className="px-3 py-2.5 font-medium">Action</th>
                    <th className="px-3 py-2.5 font-medium">Enabled</th>
                    <th className="px-3 py-2.5 text-right font-medium">
                      Delete
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {projectPolicies.map((policy) => (
                    <tr
                      key={policy.id}
                      className="transition-colors hover:bg-neutral-900/30"
                    >
                      <td className="px-3 py-2.5 font-mono text-foreground">
                        {policy.toolPattern}
                      </td>
                      <td className="px-3 py-2.5 text-neutral-300">
                        {policy.name}
                      </td>
                      <td className="px-3 py-2.5">
                        <form
                          action={updatePolicyAction}
                          className="flex items-center gap-1.5"
                        >
                          <input
                            type="hidden"
                            name="policyId"
                            value={policy.id}
                          />
                          <select
                            name="action"
                            defaultValue={policy.action}
                            className="rounded border border-neutral-800 bg-neutral-900 px-2 py-1 text-xs text-foreground focus:border-neutral-600 focus:outline-none"
                          >
                            <option value="allow">allow</option>
                            <option value="require_approval">
                              require_approval
                            </option>
                            <option value="block">block</option>
                          </select>
                          <SubmitButton
                            size="sm"
                            variant="outline"
                            className="h-6 px-2 text-[11px]"
                            pendingText="Saving..."
                          >
                            Save
                          </SubmitButton>
                        </form>
                      </td>
                      <td className="px-3 py-2.5">
                        <form action={togglePolicyEnabled}>
                          <input
                            type="hidden"
                            name="policyId"
                            value={policy.id}
                          />
                          <input
                            type="hidden"
                            name="nextEnabled"
                            value={policy.enabled ? "false" : "true"}
                          />
                          <button
                            type="submit"
                            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors ${
                              policy.enabled
                                ? "border-emerald-800/70 bg-emerald-950/60 text-emerald-300 hover:bg-emerald-950"
                                : "border-neutral-700 bg-neutral-900 text-neutral-400 hover:bg-neutral-800"
                            }`}
                          >
                            {policy.enabled ? "Enabled" : "Disabled"}
                          </button>
                        </form>
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <form action={deletePolicy}>
                          <input
                            type="hidden"
                            name="policyId"
                            value={policy.id}
                          />
                          <button
                            type="submit"
                            aria-label={`Delete policy ${policy.toolPattern}`}
                            className="inline-flex rounded p-1 text-neutral-400 transition-colors hover:bg-red-950/50 hover:text-red-300"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </form>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Hard Cost Limit */}
          <div className="border-t border-border pt-5">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <DollarSign className="h-4 w-4 text-neutral-300" /> Hard Cost
              Limit (USD)
            </h3>
            <p className="mt-1 text-xs text-muted-foreground">
              Automatically kill any run whose total cost exceeds this limit.
              Leave blank to disable.
            </p>
            <form
              action={updateHardCostLimit}
              className="mt-3 flex flex-wrap items-center gap-2"
            >
              <input
                name="hardCostLimitUsd"
                type="number"
                step="0.0001"
                min="0"
                defaultValue={project.hardCostLimitUsd ?? ""}
                placeholder="e.g. 0.50"
                className="w-48 rounded-md border border-neutral-800 bg-neutral-900 px-3 py-1.5 font-mono text-xs text-foreground placeholder:text-neutral-500 focus:border-neutral-600 focus:outline-none"
              />
              <SubmitButton size="sm" variant="outline" pendingText="Saving...">
                Save limit
              </SubmitButton>
            </form>
          </div>
        </div>

        <InvestigatorSettings
          primaryModel={investigatorCfg.primaryModel}
          primaryHost={investigatorCfg.primaryHost}
          fallbackModel={investigatorCfg.fallbackModel}
          fallbackHost={investigatorCfg.fallbackHost}
          autoInvestigate={investigatorCfg.autoInvestigate}
        />
      </div>
    </div>
  );
}
