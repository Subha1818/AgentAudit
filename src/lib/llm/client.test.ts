import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  _resetClientStateForTests,
  chatJson,
  isPrimaryInCooldown,
  LlmUnavailableError,
} from "./client";

describe("LLM client retries, cooldown, Ollama json_schema, and fallback", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.restoreAllMocks();
    _resetClientStateForTests();
    process.env.INVESTIGATOR_BASE_URL = "https://primary.example/v1";
    process.env.INVESTIGATOR_API_KEY = "sk-primary";
    process.env.INVESTIGATOR_MODEL = "primary-model";
    process.env.INVESTIGATOR_FALLBACK_BASE_URL = "http://127.0.0.1:11434/v1";
    process.env.INVESTIGATOR_FALLBACK_API_KEY = "ollama";
    process.env.INVESTIGATOR_FALLBACK_MODEL = "llama3.2";
    delete process.env.INVESTIGATOR_PROVIDER;
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    _resetClientStateForTests();
  });

  it("retries per-minute 429 honoring Retry-After and succeeds", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response("Too many requests per minute", {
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
    expect(isPrimaryInCooldown()).toBe(false);
  });

  it("does NOT retry daily-quota 429, sets cooldown, falls back immediately, and skips primary on second call", async () => {
    const quotaBody = JSON.stringify({
      error: {
        code: 429,
        status: "RESOURCE_EXHAUSTED",
        message: "Generate content requests per day limit exceeded on Free Tier.",
        details: [{ retryDelay: "600s" }],
      },
    });

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(quotaBody, { status: 429 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            model: "llama3.2",
            choices: [{ message: { content: '{"ok":true}' } }],
          }),
          { status: 200 }
        )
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

    const first = await chatJson({ system: "s", user: "u" });
    expect(fetchMock).toHaveBeenCalledTimes(2); // 1 primary + 1 fallback (no retries)
    expect(first.model).toBe("llama3.2");
    expect(first.fallbackReason).toContain("daily quota exhausted");
    expect(isPrimaryInCooldown()).toBe(true);

    // Second call during cooldown skips primary completely
    const second = await chatJson({ system: "s", user: "u" });
    expect(fetchMock).toHaveBeenCalledTimes(3); // only 1 more fetch (fallback)
    expect(second.model).toBe("llama3.2");
    expect(second.fallbackReason).toContain("cooling down until");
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
    expect(fetchMock).toHaveBeenCalledTimes(2);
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
    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(res.model).toBe("llama3.2");
  });

  it("tries json_schema for Ollama and falls back to json_object on HTTP 400 (remembering for process)", async () => {
    process.env.INVESTIGATOR_BASE_URL = "http://127.0.0.1:11434/v1";
    process.env.INVESTIGATOR_MODEL = "llama3.2";
    delete process.env.INVESTIGATOR_FALLBACK_BASE_URL;
    delete process.env.INVESTIGATOR_FALLBACK_MODEL;

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("unsupported schema", { status: 400 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            model: "llama3.2",
            choices: [{ message: { content: '{"ok":true}' } }],
          }),
          { status: 200 }
        )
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

    const res1 = await chatJson({ system: "s", user: "u" });
    expect(res1.model).toBe("llama3.2");
    expect(fetchMock).toHaveBeenCalledTimes(2);

    const firstBody = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
    const secondBody = JSON.parse(String(fetchMock.mock.calls[1][1]?.body));
    expect(firstBody.response_format.type).toBe("json_schema");
    expect(secondBody.response_format.type).toBe("json_object");

    // Next call remembers json_object immediately
    await chatJson({ system: "s", user: "u" });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    const thirdBody = JSON.parse(String(fetchMock.mock.calls[2][1]?.body));
    expect(thirdBody.response_format.type).toBe("json_object");
  });
});
