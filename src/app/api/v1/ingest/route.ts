import { NextResponse } from "next/server";
import { authenticateApiKey } from "@/lib/api-auth";
import { withApiErrorHandler } from "@/lib/api-error";
import { ingestBatch, ingestBodySchema } from "@/lib/ingest";
import {
  checkApiKeyRateLimit,
  RATE_LIMIT_INGEST_PER_MIN,
  rateLimitExceededResponse,
} from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 1024 * 1024; // 1 MB

export const POST = withApiErrorHandler(
  "POST /api/v1/ingest",
  async (request: Request) => {
    const contentLength = request.headers.get("content-length");
    if (contentLength && Number(contentLength) > MAX_BODY_BYTES) {
      return NextResponse.json(
        { error: "Payload too large (max 1 MB)" },
        { status: 413 }
      );
    }

    const authResult = await authenticateApiKey(request);
    if (!authResult) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const rateLimit = await checkApiKeyRateLimit(
      authResult.keyId,
      RATE_LIMIT_INGEST_PER_MIN
    );
    if (!rateLimit.allowed) {
      return rateLimitExceededResponse(rateLimit.retryAfterSec);
    }

    const rawBody = await request.text();
    if (Buffer.byteLength(rawBody, "utf8") > MAX_BODY_BYTES) {
      return NextResponse.json(
        { error: "Payload too large (max 1 MB)" },
        { status: 413 }
      );
    }

    let jsonBody: unknown;
    try {
      jsonBody = JSON.parse(rawBody);
    } catch {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }

    const parsed = ingestBodySchema.safeParse(jsonBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const result = await ingestBatch(authResult.projectId, parsed.data);
    if (!result.ok) {
      return NextResponse.json(
        { error: result.error },
        { status: result.status }
      );
    }

    return NextResponse.json(result.data);
  }
);
