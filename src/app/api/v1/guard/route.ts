import { NextResponse } from "next/server";
import { authenticateApiKey } from "@/lib/api-auth";
import { withApiErrorHandler } from "@/lib/api-error";
import { guardBodySchema, guardToolCall } from "@/lib/guard";
import {
  checkApiKeyRateLimit,
  RATE_LIMIT_GUARD_PER_MIN,
  rateLimitExceededResponse,
} from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = withApiErrorHandler(
  "POST /api/v1/guard",
  async (request: Request) => {
    const authResult = await authenticateApiKey(request);
    if (!authResult) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const rateLimit = await checkApiKeyRateLimit(
      authResult.keyId,
      RATE_LIMIT_GUARD_PER_MIN
    );
    if (!rateLimit.allowed) {
      return rateLimitExceededResponse(rateLimit.retryAfterSec);
    }

    let jsonBody: unknown;
    try {
      jsonBody = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }

    const parsed = guardBodySchema.safeParse(jsonBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const result = await guardToolCall(authResult.projectId, parsed.data);
    if (!result.ok) {
      return NextResponse.json(
        { error: result.error },
        { status: result.status }
      );
    }

    return NextResponse.json(result.data);
  }
);
