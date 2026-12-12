import { lt, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { rateLimits } from "@/db/schema";

export const RATE_LIMIT_INGEST_PER_MIN = 300;
export const RATE_LIMIT_GUARD_PER_MIN = 300;
export const RATE_LIMIT_APPROVAL_POLL_PER_MIN = 600;
export const MAX_EVENTS_PER_RUN = 5000;
export const MAX_PENDING_APPROVALS_PER_PROJECT = 20;

const CLEANUP_AGE_MS = 60 * 60 * 1000;

export interface RateLimitResult {
  allowed: boolean;
  count: number;
  retryAfterSec: number;
}

export async function checkApiKeyRateLimit(
  keyId: string,
  limitPerMin: number,
  now: Date = new Date()
): Promise<RateLimitResult> {
  const windowMs = Math.floor(now.getTime() / 60_000) * 60_000;
  const windowStart = new Date(windowMs);
  const retryAfterSec = Math.max(
    1,
    Math.ceil((windowMs + 60_000 - now.getTime()) / 1000)
  );

  const [row] = await db
    .insert(rateLimits)
    .values({ keyId, windowStart, count: 1 })
    .onConflictDoUpdate({
      target: [rateLimits.keyId, rateLimits.windowStart],
      set: { count: sql`${rateLimits.count} + 1` },
    })
    .returning({ count: rateLimits.count });

  const count = row?.count ?? 1;

  // Opportunistically clean up expired buckets older than 1 hour.
  const cutoff = new Date(windowMs - CLEANUP_AGE_MS);
  try {
    await db.delete(rateLimits).where(lt(rateLimits.windowStart, cutoff));
  } catch (err) {
    console.warn("Rate limit cleanup warning:", err);
  }

  return {
    allowed: count <= limitPerMin,
    count,
    retryAfterSec,
  };
}

export function rateLimitExceededResponse(retryAfterSec: number) {
  return NextResponse.json(
    { error: "Rate limit exceeded" },
    {
      status: 429,
      headers: {
        "Retry-After": String(retryAfterSec),
      },
    }
  );
}
