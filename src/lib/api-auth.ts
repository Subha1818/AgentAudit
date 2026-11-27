import crypto from "crypto";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { apiKeys } from "@/db/schema";

export interface ApiAuthResult {
  projectId: string;
  keyId: string;
}

const LAST_USED_THROTTLE_MS = 60_000;

export async function authenticateApiKey(
  request: Request
): Promise<ApiAuthResult | null> {
  const authHeader = request.headers.get("authorization");
  if (!authHeader) {
    return null;
  }

  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    return null;
  }

  const rawKey = match[1].trim();
  if (!rawKey) {
    return null;
  }

  const keyHash = crypto.createHash("sha256").update(rawKey).digest("hex");

  const [keyRow] = await db
    .select({
      id: apiKeys.id,
      projectId: apiKeys.projectId,
      lastUsedAt: apiKeys.lastUsedAt,
    })
    .from(apiKeys)
    .where(and(eq(apiKeys.keyHash, keyHash), isNull(apiKeys.revokedAt)))
    .limit(1);

  if (!keyRow) {
    return null;
  }

  const now = new Date();
  if (
    !keyRow.lastUsedAt ||
    now.getTime() - keyRow.lastUsedAt.getTime() >= LAST_USED_THROTTLE_MS
  ) {
    await db
      .update(apiKeys)
      .set({ lastUsedAt: now })
      .where(eq(apiKeys.id, keyRow.id));
  }

  return {
    projectId: keyRow.projectId,
    keyId: keyRow.id,
  };
}
