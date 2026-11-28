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
}

const REQUEST_TIMEOUT_MS = 60_000;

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

async function callProvider(
  cfg: ProviderConfig,
  options: ChatJsonOptions
): Promise<ChatJsonResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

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
      throw new Error(`HTTP ${res.status} from ${cfg.providerHost}`);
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
      throw new Error(
        `Request to ${cfg.providerHost} timed out after ${REQUEST_TIMEOUT_MS}ms`
      );
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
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
      const result = await callProvider(cfg, options);
      if (attempts.length > 0) {
        result.fallbackReason = attempts.join("; ");
      }
      return result;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      attempts.push(`${cfg.providerHost} (${cfg.model}): ${msg}`);
    }
  }

  throw new LlmUnavailableError(
    `All LLM providers failed: ${attempts.join("; ")}`,
    attempts
  );
}
