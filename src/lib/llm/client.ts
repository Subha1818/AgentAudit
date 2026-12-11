export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface ChatJsonOptions {
  system: string;
  user: string;
  maxTokens?: number;
  messages?: ChatMessage[];
  /** Optional builder when caller wants a different prompt for primary vs fallback */
  buildPromptForProvider?: (isFallback: boolean) => {
    system: string;
    user: string;
  };
  /** Optional custom JSON schema for Ollama structured outputs */
  jsonSchema?: Record<string, unknown>;
}

export interface ChatJsonResult {
  text: string;
  model: string;
  provider: string;
  usedFallback?: boolean;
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
  isFallback: boolean;
}

interface CooldownEntry {
  until: number;
  reason: string;
}

const PRIMARY_TIMEOUT_MS = 25_000;
const FALLBACK_TIMEOUT_MS = 60_000;
const PRIMARY_MAX_RETRIES = 2;
const DEFAULT_QUOTA_COOLDOWN_MS = 30 * 60 * 1000;
const RETRYABLE_STATUSES = new Set([429, 500, 503, 504]);
const NON_RETRYABLE_STATUSES = new Set([400, 401, 403, 404]);

const INVESTIGATION_JSON_SCHEMA: Record<string, unknown> = {
  type: "object",
  additionalProperties: false,
  properties: {
    summary: { type: "string" },
    whatHappened: { type: "array", items: { type: "string" } },
    whyItMatters: { type: "string" },
    likelyRootCause: { type: "string" },
    recommendedActions: { type: "array", items: { type: "string" } },
    citedSteps: { type: "array", items: { type: "integer" } },
    confidence: { type: "string", enum: ["low", "medium", "high"] },
  },
  required: [
    "summary",
    "whatHappened",
    "whyItMatters",
    "likelyRootCause",
    "recommendedActions",
    "citedSteps",
    "confidence",
  ],
};

// In-memory process-level state for provider cooldowns & Ollama json_schema fallback
const providerCooldowns = new Map<string, CooldownEntry>();
const ollamaPreferJsonObject = new Set<string>();

export function _resetClientStateForTests(): void {
  providerCooldowns.clear();
  ollamaPreferJsonObject.clear();
}

class NonRetryableHttpError extends Error {
  public readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "NonRetryableHttpError";
    this.status = status;
  }
}

class QuotaExhaustedError extends Error {
  public readonly cooldownMs: number;

  constructor(message: string, cooldownMs: number) {
    super(message);
    this.name = "QuotaExhaustedError";
    this.cooldownMs = cooldownMs;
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

function parseDelayStringMs(val: string): number | undefined {
  const secMatch = val.trim().match(/^(\d+(?:\.\d+)?)s$/i);
  if (secMatch) {
    return Math.max(1000, Math.round(Number(secMatch[1]) * 1000));
  }
  const num = Number(val.trim());
  if (Number.isFinite(num) && num >= 0) {
    return Math.max(1000, Math.round(num * 1000));
  }
  return undefined;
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

function parseQuotaCooldownMs(bodyText: string, retryAfterHeader: string | null): number {
  try {
    const parsed = JSON.parse(bodyText) as
      | { details?: Array<{ retryDelay?: string }>; error?: { details?: Array<{ retryDelay?: string }> } }
      | Array<{ error?: { details?: Array<{ retryDelay?: string }> } }>;
    const root = Array.isArray(parsed) ? parsed[0]?.error : parsed?.error ?? parsed;
    const details = root?.details;
    if (Array.isArray(details)) {
      for (const d of details) {
        if (typeof d?.retryDelay === "string") {
          const ms = parseDelayStringMs(d.retryDelay);
          if (ms) return ms;
        }
      }
    }
  } catch {
    // ignore JSON parse failure
  }

  const headerMs = parseRetryAfterMs(retryAfterHeader);
  if (headerMs) return headerMs;

  return DEFAULT_QUOTA_COOLDOWN_MS;
}

function isDailyQuotaBody(bodyText: string): boolean {
  return /RESOURCE_EXHAUSTED|\bquota\b|per day/i.test(bodyText);
}

function extractHost(baseUrl: string): string {
  try {
    return new URL(baseUrl).host;
  } catch {
    return baseUrl;
  }
}

function isOllamaProvider(cfg: ProviderConfig): boolean {
  return (
    cfg.providerHost.includes(":11434") ||
    cfg.baseUrl.includes(":11434") ||
    process.env.INVESTIGATOR_PROVIDER === "ollama"
  );
}

function cooldownKey(cfg: ProviderConfig): string {
  return `${cfg.providerHost}:${cfg.model}`;
}

export function getProviderCooldown(cfg: ProviderConfig): CooldownEntry | null {
  const key = cooldownKey(cfg);
  const entry = providerCooldowns.get(key);
  if (!entry) return null;
  if (Date.now() >= entry.until) {
    providerCooldowns.delete(key);
    return null;
  }
  return entry;
}

export function isPrimaryInCooldown(): boolean {
  const primary = getPrimaryConfig();
  if (!primary) return false;
  return getProviderCooldown(primary) !== null;
}

function formatTimeHHMM(msTimestamp: number): string {
  const d = new Date(msTimestamp);
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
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
    isFallback: false,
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
    isFallback: true,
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
  autoInvestigate: boolean;
} {
  const primary = getPrimaryConfig();
  const fallback = getFallbackConfig();

  return {
    primaryModel: primary?.model ?? "Not configured",
    primaryHost: primary?.providerHost ?? "Not configured",
    fallbackModel: fallback?.model ?? null,
    fallbackHost: fallback?.providerHost ?? null,
    autoInvestigate: process.env.INVESTIGATOR_AUTO === "true",
  };
}

function buildResponseFormat(
  cfg: ProviderConfig,
  options: ChatJsonOptions,
  forceJsonObject: boolean
): Record<string, unknown> {
  if (
    !forceJsonObject &&
    isOllamaProvider(cfg) &&
    !ollamaPreferJsonObject.has(cfg.providerHost)
  ) {
    return {
      type: "json_schema",
      json_schema: {
        name: "investigation",
        strict: true,
        schema: options.jsonSchema ?? INVESTIGATION_JSON_SCHEMA,
      },
    };
  }
  return { type: "json_object" };
}

async function callProviderOnce(
  cfg: ProviderConfig,
  options: ChatJsonOptions,
  forceJsonObject = false
): Promise<ChatJsonResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), cfg.timeoutMs);

  let messages: ChatMessage[];
  if (options.messages) {
    messages = options.messages;
  } else if (options.buildPromptForProvider) {
    const built = options.buildPromptForProvider(cfg.isFallback);
    messages = [
      { role: "system", content: built.system },
      { role: "user", content: built.user },
    ];
  } else {
    messages = [
      { role: "system", content: options.system },
      { role: "user", content: options.user },
    ];
  }

  try {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (cfg.apiKey) {
      headers.Authorization = `Bearer ${cfg.apiKey}`;
    }

    const responseFormat = buildResponseFormat(cfg, options, forceJsonObject);

    const res = await fetch(`${cfg.baseUrl}/chat/completions`, {
      method: "POST",
      headers,
      signal: controller.signal,
      body: JSON.stringify({
        model: cfg.model,
        messages,
        response_format: responseFormat,
        temperature: 0.2,
        max_tokens: options.maxTokens ?? 1024,
      }),
    });

    if (!res.ok) {
      const bodyText = await res.text().catch(() => "");

      if (res.status === 400 && responseFormat.type === "json_schema" && !forceJsonObject) {
        ollamaPreferJsonObject.add(cfg.providerHost);
        clearTimeout(timer);
        return callProviderOnce(cfg, options, true);
      }

      if (res.status === 429) {
        if (isDailyQuotaBody(bodyText)) {
          const cooldownMs = parseQuotaCooldownMs(
            bodyText,
            res.headers.get("retry-after")
          );
          throw new QuotaExhaustedError(
            `HTTP 429 daily quota exhausted from ${cfg.providerHost}`,
            cooldownMs
          );
        }
        const retryAfterMs = parseRetryAfterMs(res.headers.get("retry-after"));
        throw new RetryableHttpError(
          `HTTP 429 from ${cfg.providerHost}`,
          retryAfterMs
        );
      }

      if (NON_RETRYABLE_STATUSES.has(res.status)) {
        throw new NonRetryableHttpError(
          `HTTP ${res.status} from ${cfg.providerHost}`,
          res.status
        );
      }
      if (RETRYABLE_STATUSES.has(res.status)) {
        const retryAfterMs = parseRetryAfterMs(res.headers.get("retry-after"));
        throw new RetryableHttpError(
          `HTTP ${res.status} from ${cfg.providerHost}`,
          retryAfterMs
        );
      }
      throw new NonRetryableHttpError(
        `HTTP ${res.status} from ${cfg.providerHost}`,
        res.status
      );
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
      usedFallback: cfg.isFallback,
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

      if (err instanceof QuotaExhaustedError) {
        const until = Date.now() + err.cooldownMs;
        providerCooldowns.set(cooldownKey(cfg), {
          until,
          reason: "daily quota exhausted",
        });
        attempts.push(
          `${cfg.isFallback ? "fallback" : "primary"} cooling down until ${formatTimeHHMM(until)} (daily quota exhausted)`
        );
        throw err;
      }

      attempts.push(
        `${cfg.providerHost} (${cfg.model}) attempt ${attempt + 1}: ${msg}`
      );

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
    const cd = getProviderCooldown(cfg);
    if (cd) {
      attempts.push(
        `${cfg.isFallback ? "fallback" : "primary"} cooling down until ${formatTimeHHMM(cd.until)} (${cd.reason})`
      );
      continue;
    }

    try {
      const result = await callProviderWithRetries(cfg, options, attempts);
      if (attempts.length > 0) {
        const reasonPrefix = attempts.join("; ");
        result.fallbackReason = cfg.isFallback
          ? `${reasonPrefix}, used fallback ${result.model}`
          : reasonPrefix;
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
