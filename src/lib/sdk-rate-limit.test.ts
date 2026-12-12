import { afterEach, describe, expect, it, vi } from "vitest";
import { AgentAudit } from "../../packages/sdk/src/index";

describe("AgentAudit SDK 429 Retry-After handling", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("retries ingest batch on 429 honoring Retry-After header", async () => {
    vi.useFakeTimers();
    let ingestAttempt = 0;
    const fetchMock = vi.fn(async (url: string | URL | Request) => {
      const u = String(url);
      if (u.includes("/api/v1/ingest")) {
        ingestAttempt++;
        if (ingestAttempt === 1) {
          return new Response(JSON.stringify({ error: "Rate limit exceeded" }), {
            status: 429,
            headers: { "Retry-After": "1" },
          });
        }
        return new Response(
          JSON.stringify({ accepted: 2, duplicates: 0, runStatus: "success" }),
          { status: 200 }
        );
      }
      return new Response(JSON.stringify({ decision: "allow" }), { status: 200 });
    });

    vi.stubGlobal("fetch", fetchMock);

    const audit = new AgentAudit({
      apiKey: "aa_live_test",
      baseUrl: "http://example.test",
      agentName: "test-agent",
      flushIntervalMs: 60_000,
    });

    const run = audit.startRun({ goal: "test" });
    const endPromise = run.end("success");

    await vi.advanceTimersByTimeAsync(1100);
    await endPromise;

    expect(ingestAttempt).toBe(2);
    expect(run.status).toBe("success");
  });

  it("retries guard call on 429 honoring Retry-After header", async () => {
    vi.useFakeTimers();
    let guardAttempt = 0;
    const fetchMock = vi.fn(async (url: string | URL | Request) => {
      const u = String(url);
      if (u.includes("/api/v1/guard")) {
        guardAttempt++;
        if (guardAttempt === 1) {
          return new Response(JSON.stringify({ error: "Rate limit exceeded" }), {
            status: 429,
            headers: { "Retry-After": "1" },
          });
        }
        return new Response(JSON.stringify({ decision: "allow" }), {
          status: 200,
        });
      }
      return new Response(
        JSON.stringify({ accepted: 1, duplicates: 0, runStatus: "running" }),
        { status: 200 }
      );
    });

    vi.stubGlobal("fetch", fetchMock);

    const audit = new AgentAudit({
      apiKey: "aa_live_test",
      baseUrl: "http://example.test",
      agentName: "test-agent",
      flushIntervalMs: 60_000,
    });

    const run = audit.startRun({ goal: "test" });
    const toolPromise = run.tool("search_web", { q: "hi" }, async () => "ok");

    await vi.advanceTimersByTimeAsync(1100);
    const result = await toolPromise;
    await run.end("success");

    expect(result).toBe("ok");
    expect(guardAttempt).toBe(2);
  });
});
