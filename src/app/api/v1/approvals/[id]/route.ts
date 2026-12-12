import { NextResponse } from "next/server";
import { authenticateApiKey } from "@/lib/api-auth";
import { withApiErrorHandler } from "@/lib/api-error";
import { getApprovalStatus } from "@/lib/approvals";
import {
  checkApiKeyRateLimit,
  RATE_LIMIT_APPROVAL_POLL_PER_MIN,
  rateLimitExceededResponse,
} from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = withApiErrorHandler(
  "GET /api/v1/approvals/[id]",
  async (request: Request, context: { params: Promise<{ id: string }> }) => {
    const authResult = await authenticateApiKey(request);
    if (!authResult) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const rateLimit = await checkApiKeyRateLimit(
      authResult.keyId,
      RATE_LIMIT_APPROVAL_POLL_PER_MIN
    );
    if (!rateLimit.allowed) {
      return rateLimitExceededResponse(rateLimit.retryAfterSec);
    }

    const { id } = await context.params;
    const result = await getApprovalStatus(authResult.projectId, id);
    if (!result.ok) {
      return NextResponse.json(
        { error: result.error },
        { status: result.status }
      );
    }

    return NextResponse.json({
      status: result.data.status,
      runStatus: result.data.runStatus,
      reason: result.data.reason,
    });
  }
);
