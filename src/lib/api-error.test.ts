import { describe, expect, it, vi } from "vitest";
import { withApiErrorHandler } from "./api-error";

describe("withApiErrorHandler", () => {
  it("returns generic Internal error JSON with requestId and hides stack/message", async () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const handler = withApiErrorHandler("GET /api/test", async () => {
      throw new Error("SELECT * FROM users failed: password=secret_internal");
    });

    const res = await handler();
    expect(res.status).toBe(500);
    const body = (await res.json()) as { error: string; requestId: string };
    expect(body.error).toBe("Internal error");
    expect(body.requestId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
    );
    expect(JSON.stringify(body)).not.toContain("secret_internal");
    expect(JSON.stringify(body)).not.toContain("SELECT");
    expect(errSpy).toHaveBeenCalledTimes(1);

    errSpy.mockRestore();
  });
});
