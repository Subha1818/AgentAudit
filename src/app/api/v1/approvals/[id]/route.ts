import { NextResponse } from "next/server";
import { authenticateApiKey } from "@/lib/api-auth";
import { getApprovalStatus } from "@/lib/approvals";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const authResult = await authenticateApiKey(request);
    if (!authResult) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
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
  } catch (error) {
    console.error("Approval poll error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
