import { NextResponse } from "next/server";

export function withApiErrorHandler<TArgs extends unknown[]>(
  routeLabel: string,
  handler: (...args: TArgs) => Promise<Response>
): (...args: TArgs) => Promise<Response> {
  return async (...args: TArgs): Promise<Response> => {
    try {
      return await handler(...args);
    } catch (error) {
      const requestId = crypto.randomUUID();
      console.error(`[API Error] ${routeLabel} (${requestId}):`, error);
      return NextResponse.json(
        { error: "Internal error", requestId },
        { status: 500 }
      );
    }
  };
}
