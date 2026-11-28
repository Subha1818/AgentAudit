export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface ChatJsonOptions {
  system: string;
  user: string;
  maxTokens?: number;
  messages?: ChatMessage[];
}

export interface ChatJsonResult {
  text: string;
  model: string;
  provider: string;
  fallbackReason?: string;
  attempts?: string[];
}

export class LlmUnavailableError extends Error {
  public readonly attempts: string[];

  constructor(message: string, attempts: string[] = []) {
    super(message);
    this.name = "LlmUnavailableError";
    this.attempts = attempts;
  }
}

interface ProviderConfig {
  baseUrl: string;
  apiKey: string;
  model: string;
  providerHost: string;
  timeoutMs: number;
  maxRetries: number;
}

const PRIMARY_TIMEOUT_MS = 25_000;
const FALLBACK_TIMEOUT_MS = 60_000;
const PRIMARY_MAX_RETRIES = 2;
const RETRYABLE_STATUSES = new Set([429, 500, 503, 504]);
const NON_RETRYABLE_STATUSES = new Set([400, 401, 403, 404]);

class NonRetryableHttpError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NonRetryableHttpError";
  }
}

class RetryableHttpError extends Error {
  public readonly retryAfterMs?: number;

  constructor(message: string, retryAfterMs?: number) {
    super(message);
    this.name = "RetryableHttpError";
    this.retryAfterMs = retryAfterMs;
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseRetryAfterMs(headerVal: string | null): number | undefined {
  if (!headerVal) return undefined;
  const trimmed = headerVal.trim();
  const seconds = Number(trimmed);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.min(seconds * 1000, 10_000);
  }
  const dateMs = Date.parse(trimmed);
  if (!Number.isNaN(dateMs)) {
    return Math.min(Math.max(0, dateMs - Date.now()), 10_000);
  }
  return undefined;
}

function extractHost(baseUrl: string): string {
  try {
    return new URL(baseUrl).host;
  } catch {
    return baseUrl;
  }
}

function getPrimaryConfig(): ProviderConfig | null {
  const baseUrl = (
    process.env.INVESTIGATOR_BASE_URL ?? "http://127.0.0.1:11434/v1"
  ).trim();
  const model = (process.env.INVESTIGATOR_MODEL ?? "llama3.2").trim();
  const apiKey = (process.env.INVESTIGATOR_API_KEY ?? "ollama").trim();

  if (!baseUrl || !model) return null;

  return {
    baseUrl: baseUrl.replace(/\/+$/, ""),
    apiKey,
    model,
    providerHost: extractHost(baseUrl),
    timeoutMs: PRIMARY_TIMEOUT_MS,
    maxRetries: PRIMARY_MAX_RETRIES,
  };
}

function getFallbackConfig(): ProviderConfig | null {
  const baseUrl = (process.env.INVESTIGATOR_FALLBACK_BASE_URL ?? "").trim();
  const model = (process.env.INVESTIGATOR_FALLBACK_MODEL ?? "").trim();
  const apiKey = (process.env.INVESTIGATOR_FALLBACK_API_KEY ?? "").trim();

  if (!baseUrl || !model) return null;

  return {
    baseUrl: baseUrl.replace(/\/+$/, ""),
    apiKey,
    model,
    providerHost: extractHost(baseUrl),
    timeoutMs: FALLBACK_TIMEOUT_MS,
    maxRetries: 0,
  };
}

export function isLlmConfigured(): boolean {
  return Boolean(getPrimaryConfig() || getFallbackConfig());
}

export function getInvestigatorDisplayConfig(): {
  primaryModel: string;
  primaryHost: string;
  fallbackModel: string | null;
  fallbackHost: string | null;
} {
  const primary = getPrimaryConfig();
  const fallback = getFallbackConfig();

  return {
    primaryModel: primary?.model ?? "Not configured",
    primaryHost: primary?.providerHost ?? "Not configured",
    fallbackModel: fallback?.model ?? null,
    fallbackHost: fallback?.providerHost ?? null,
  };
}

async function callProviderOnce(
  cfg: ProviderConfig,
  options: ChatJsonOptions
): Promise<ChatJsonResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), cfg.timeoutMs);

  const messages: ChatMessage[] = options.messages ?? [
    { role: "system", content: options.system },
    { role: "user", content: options.user },
  ];

  try {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (cfg.apiKey) {
      headers.Authorization = `Bearer ${cfg.apiKey}`;
    }

    const res = await fetch(`${cfg.baseUrl}/chat/completions`, {
      method: "POST",
      headers,
      signal: controller.signal,
      body: JSON.stringify({
        model: cfg.model,
        messages,
        response_format: { type: "json_object" },
        temperature: 0.2,
        max_tokens: options.maxTokens ?? 1024,
      }),
    });

    if (!res.ok) {
      if (NON_RETRYABLE_STATUSES.has(res.status)) {
        throw new NonRetryableHttpError(`HTTP ${res.status} from ${cfg.providerHost}`);
      }
      if (RETRYABLE_STATUSES.has(res.status)) {
        const retryAfterMs = parseRetryAfterMs(res.headers.get("retry-after"));
        throw new RetryableHttpError(
          `HTTP ${res.status} from ${cfg.providerHost}`,
          retryAfterMs
        );
      }
      throw new NonRetryableHttpError(`HTTP ${res.status} from ${cfg.providerHost}`);
    }

    const data = (await res.json()) as {
      model?: string;
      choices?: Array<{ message?: { content?: string | null } }>;
    };

    const content = data?.choices?.[0]?.message?.content;
    if (!content || typeof content !== "string") {
      throw new Error(`Empty completion content from ${cfg.providerHost}`);
    }

    return {
      text: content,
      model: data.model || cfg.model,
      provider: cfg.providerHost,
    };
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      throw new RetryableHttpError(
        `Request to ${cfg.providerHost} timed out after ${cfg.timeoutMs}ms`
      );
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function callProviderWithRetries(
  cfg: ProviderConfig,
  options: ChatJsonOptions,
  attempts: string[]
): Promise<ChatJsonResult> {
  for (let attempt = 0; attempt <= cfg.maxRetries; attempt++) {
    try {
      return await callProviderOnce(cfg, options);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      attempts.push(`${cfg.providerHost} (${cfg.model}) attempt ${attempt + 1}: ${msg}`);

      if (err instanceof NonRetryableHttpError || attempt >= cfg.maxRetries) {
        throw err;
      }

      const backoffMs = 1000 * Math.pow(2, attempt);
      const jitterMs = Math.floor(Math.random() * 300);
      const waitMs =
        err instanceof RetryableHttpError && err.retryAfterMs !== undefined
          ? err.retryAfterMs
          : backoffMs + jitterMs;

      await sleep(waitMs);
    }
  }

  throw new Error(`Exhausted retries for ${cfg.providerHost}`);
}

export async function chatJson(
  options: ChatJsonOptions
): Promise<ChatJsonResult> {
  const providers = [getPrimaryConfig(), getFallbackConfig()].filter(
    (p): p is ProviderConfig => p !== null
  );

  if (providers.length === 0) {
    throw new LlmUnavailableError("No investigator LLM provider configured");
  }

  const attempts: string[] = [];

  for (const cfg of providers) {
    try {
      const result = await callProviderWithRetries(cfg, options, attempts);
      if (attempts.length > 0) {
        result.fallbackReason = attempts.join("; ");
        result.attempts = attempts;
      }
      return result;
    } catch {
      // Try next provider
    }
  }

  throw new LlmUnavailableError(
    `All LLM providers failed: ${attempts.join("; ")}`,
    attempts
  );
}
