import { Settings, Key, Shield } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function SettingsPage() {
  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-foreground">
          <Settings className="h-6 w-6 text-neutral-400" /> Settings
        </h1>
        <p className="text-sm text-muted-foreground">
          Manage workspace preferences, safety rules, API keys, and notification channels.
        </p>
      </div>

      <div className="space-y-4">
        <div className="rounded-xl border border-border bg-card p-5">
          <h3 className="flex items-center gap-2 text-base font-semibold text-foreground">
            <Key className="h-4 w-4 text-neutral-300" /> API Keys & Ingestion
          </h3>
          <p className="mt-1 text-xs text-muted-foreground">
            Configure SDK ingestion tokens for sending telemetry to AgentAudit.
          </p>
          <div className="mt-4 flex items-center gap-3">
            <input
              type="password"
              value="aga_sec_live_9948271038472910"
              readOnly
              className="w-80 rounded-md border border-input bg-neutral-900 px-3 py-1.5 font-mono text-xs text-muted-foreground"
            />
            <Button size="sm" variant="outline">
              Regenerate Key
            </Button>
          </div>
        </div>

        <div className="rounded-xl border border-border bg-card p-5">
          <h3 className="flex items-center gap-2 text-base font-semibold text-foreground">
            <Shield className="h-4 w-4 text-neutral-300" /> Safety & Guardrails
          </h3>
          <p className="mt-1 text-xs text-muted-foreground">
            Global halt triggers and human-in-the-loop policies.
          </p>
          <div className="mt-4 space-y-2 text-xs text-neutral-300">
            <label className="flex items-center gap-2">
              <input type="checkbox" defaultChecked className="rounded border-neutral-700" />
              <span>Halt execution automatically when tool error count exceeds 5</span>
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" defaultChecked className="rounded border-neutral-700" />
              <span>Require manual approval for external network requests & bash commands</span>
            </label>
          </div>
        </div>
      </div>
    </div>
  );
}
