import { db } from "@/db";
import { policies } from "@/db/schema";

export const DEFAULT_POLICIES: Array<{
  name: string;
  toolPattern: string;
  action: "require_approval";
}> = [
  { name: "Approve outbound emails", toolPattern: "send_email", action: "require_approval" },
  { name: "Approve outbound messages", toolPattern: "send_message", action: "require_approval" },
  { name: "Approve HTTP POST requests", toolPattern: "http_post", action: "require_approval" },
  { name: "Approve delete operations", toolPattern: "delete_*", action: "require_approval" },
  { name: "Approve drop operations", toolPattern: "drop_*", action: "require_approval" },
  { name: "Approve exec commands", toolPattern: "exec", action: "require_approval" },
  { name: "Approve shell commands", toolPattern: "shell", action: "require_approval" },
  { name: "Approve transfer operations", toolPattern: "transfer_*", action: "require_approval" },
];

export async function seedDefaultPolicies(projectId: string): Promise<void> {
  await db
    .insert(policies)
    .values(
      DEFAULT_POLICIES.map((p) => ({
        projectId,
        name: p.name,
        toolPattern: p.toolPattern,
        action: p.action,
        enabled: true,
      }))
    )
    .onConflictDoNothing({
      target: [policies.projectId, policies.toolPattern],
    });
}
