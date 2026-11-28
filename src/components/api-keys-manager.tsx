"use client";

import { useState, useTransition } from "react";
import { Key, Copy, Check, Plus, Ban, AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  createApiKey,
  revokeApiKey,
  type CreatedApiKeyResult,
} from "@/app/dashboard/settings/actions";

export interface ApiKeyListItem {
  id: string;
  name: string;
  keyPrefix: string;
  lastUsedAt: Date | null;
  revokedAt: Date | null;
  createdAt: Date;
}

interface ApiKeysManagerProps {
  initialKeys: ApiKeyListItem[];
  projectName: string;
}

export function ApiKeysManager({
  initialKeys,
  projectName,
}: ApiKeysManagerProps) {
  const [keyName, setKeyName] = useState("");
  const [newlyCreated, setNewlyCreated] = useState<CreatedApiKeyResult | null>(
    null
  );
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setCopied(false);

    startTransition(async () => {
      try {
        const result = await createApiKey(keyName);
        setNewlyCreated(result);
        setKeyName("");
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Failed to create API key"
        );
      }
    });
  }

  function handleRevoke(keyId: string) {
    setError(null);
    startTransition(async () => {
      try {
        await revokeApiKey(keyId);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Failed to revoke API key"
        );
      }
    });
  }

  async function handleCopy(text: string) {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="rounded-xl border border-border bg-card p-6">
      <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="flex items-center gap-2 text-base font-semibold text-foreground">
            <Key className="h-4 w-4 text-neutral-300" />
            API Keys
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Manage SDK ingestion keys for{" "}
            <span className="font-medium text-neutral-300">{projectName}</span>.
          </p>
        </div>
      </div>

      {/* Create Form */}
      <form
        onSubmit={handleCreate}
        className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center"
      >
        <input
          type="text"
          value={keyName}
          onChange={(e) => setKeyName(e.target.value)}
          placeholder="Key name (e.g. Production Agent)"
          maxLength={64}
          className="h-9 w-full rounded-md border border-input bg-neutral-900 px-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring sm:max-w-xs"
        />
        <Button type="submit" size="sm" disabled={isPending} className="h-9">
          <Plus className="mr-1.5 h-4 w-4" />
          {isPending ? "Creating..." : "Create API Key"}
        </Button>
      </form>

      {error && (
        <div className="mt-4 flex items-center gap-2 rounded-md border border-red-900/60 bg-red-950/40 px-3 py-2 text-xs text-red-300">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* One-time reveal banner */}
      {newlyCreated && (
        <div className="mt-5 rounded-lg border border-emerald-800/70 bg-emerald-950/30 p-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-xs font-semibold text-emerald-300">
                API Key Created: {newlyCreated.name}
              </p>
              <p className="mt-1 text-xs text-neutral-300">
                Copy this key now. For security, it will never be shown again.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setNewlyCreated(null)}
              className="text-xs text-neutral-400 hover:text-neutral-200"
            >
              Dismiss
            </button>
          </div>
          <div className="mt-3 flex items-center gap-2">
            <code className="flex-1 overflow-x-auto rounded border border-neutral-800 bg-neutral-950 px-3 py-2 font-mono text-xs text-neutral-100">
              {newlyCreated.fullKey}
            </code>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => handleCopy(newlyCreated.fullKey)}
              className="shrink-0 border-neutral-700 bg-neutral-900"
            >
              {copied ? (
                <>
                  <Check className="mr-1.5 h-3.5 w-3.5 text-emerald-400" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="mr-1.5 h-3.5 w-3.5" />
                  Copy
                </>
              )}
            </Button>
          </div>
        </div>
      )}

      {/* Key List */}
      <div className="mt-6 overflow-hidden rounded-lg border border-border">
        {initialKeys.length === 0 ? (
          <div className="p-6 text-center text-xs text-muted-foreground">
            No API keys created yet. Create one above to authenticate your agent
            SDK.
          </div>
        ) : (
          <div className="divide-y divide-border">
            {initialKeys.map((item) => {
              const isRevoked = !!item.revokedAt;
              return (
                <div
                  key={item.id}
                  className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2.5">
                      <span className="truncate text-sm font-medium text-foreground">
                        {item.name}
                      </span>
                      <span
                        className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ${
                          isRevoked
                            ? "border border-neutral-800 bg-neutral-900 text-neutral-500"
                            : "border border-emerald-900/80 bg-emerald-950/60 text-emerald-400"
                        }`}
                      >
                        {isRevoked ? "Revoked" : "Active"}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                      <span className="font-mono text-neutral-300">
                        {item.keyPrefix}••••••••
                      </span>
                      <span suppressHydrationWarning>
                        Created{" "}
                        {new Date(item.createdAt).toLocaleDateString()}
                      </span>
                      <span suppressHydrationWarning>
                        {item.lastUsedAt
                          ? `Last used ${new Date(item.lastUsedAt).toLocaleDateString()}`
                          : "Never used"}
                      </span>
                    </div>
                  </div>

                  {!isRevoked && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={isPending}
                      onClick={() => handleRevoke(item.id)}
                      className="shrink-0 border-red-950/80 bg-transparent text-red-400 hover:bg-red-950/50 hover:text-red-300"
                    >
                      <Ban className="mr-1.5 h-3.5 w-3.5" />
                      Revoke
                    </Button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
