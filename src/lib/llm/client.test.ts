import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { chatJson, LlmUnavailableError } from "./client";

describe("LLM client retries, backoff, and fallback", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.restoreAllMocks();
    process.env.INVESTIGATOR_BASE_URL = "https://primary.example/v1";
    process.env.INVESTIGATOR_API_KEY = "sk-primary";
    process.env.INVESTIGATOR_MODEL = "primary-model";
    process.env.INVESTIGATOR_FALLBACK_BASE_URL = "http://127.0.0.1:11434/v1";
    process.env.INVESTIGATOR_FALLBACK_API_KEY = "ollama";
    process.env.INVESTIGATOR_FALLBACK_MODEL = "llama3.2";
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it("retries primary on HTTP 429 honoring Retry-After and succeeds", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response("rate limited", {
          status: 429,
          headers: { "Retry-After": "0" },
        })
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            model: "primary-model",
            choices: [{ message: { content: '{"ok":true}' } }],
          }),
          { status: 200 }
        )
      );

    vi.stubGlobal("fetch", fetchMock);

    const res = await chatJson({ system: "s", user: "u" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(res.model).toBe("primary-model");
    expect(res.text).toBe('{"ok":true}');
  });

  it("does NOT retry primary on HTTP 404 and falls back immediately", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("not found", { status: 404 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            model: "llama3.2",
            choices: [{ message: { content: '{"ok":true}' } }],
          }),
          { status: 200 }
        )
      );

    vi.stubGlobal("fetch", fetchMock);

    const res = await chatJson({ system: "s", user: "u" });
    expect(fetchMock).toHaveBeenCalledTimes(2); // 1 primary + 1 fallback
    expect(res.model).toBe("llama3.2");
    expect(res.fallbackReason).toContain("HTTP 404");
  });

  it("does NOT retry primary on HTTP 401", async () => {
    delete process.env.INVESTIGATOR_FALLBACK_BASE_URL;
    delete process.env.INVESTIGATOR_FALLBACK_MODEL;

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("unauthorized", { status: 401 }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(chatJson({ system: "s", user: "u" })).rejects.toThrow(
      LlmUnavailableError
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("retries primary up to 2 times on HTTP 503 then falls back", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response("unavailable", { status: 503, headers: { "Retry-After": "0" } })
      )
      .mockResolvedValueOnce(
        new Response("unavailable", { status: 503, headers: { "Retry-After": "0" } })
      )
      .mockResolvedValueOnce(
        new Response("unavailable", { status: 503, headers: { "Retry-After": "0" } })
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            model: "llama3.2",
            choices: [{ message: { content: '{"ok":true}' } }],
          }),
          { status: 200 }
        )
      );

    vi.stubGlobal("fetch", fetchMock);

    const res = await chatJson({ system: "s", user: "u" });
    expect(fetchMock).toHaveBeenCalledTimes(4); // 3 primary attempts + 1 fallback
    expect(res.model).toBe("llama3.2");
  });
});
