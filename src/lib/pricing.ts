export interface ModelPrice {
  input: number;
  output: number;
}

/**
 * USD cost per 1,000,000 tokens.
 */
export const MODEL_PRICES: Record<string, ModelPrice> = {
  "gpt-4o": { input: 2.5, output: 10.0 },
  "gpt-4o-mini": { input: 0.15, output: 0.6 },
  "gpt-4.1": { input: 2.0, output: 8.0 },
  "gpt-4.1-mini": { input: 0.4, output: 1.6 },
  "gpt-4.1-nano": { input: 0.1, output: 0.4 },
  "o3-mini": { input: 1.1, output: 4.4 },
  "o4-mini": { input: 1.1, output: 4.4 },
  "claude-sonnet": { input: 3.0, output: 15.0 },
  "claude-3-5-sonnet": { input: 3.0, output: 15.0 },
  "claude-3-7-sonnet": { input: 3.0, output: 15.0 },
  "claude-sonnet-4": { input: 3.0, output: 15.0 },
  "claude-haiku": { input: 0.8, output: 4.0 },
  "claude-3-5-haiku": { input: 0.8, output: 4.0 },
  "claude-opus": { input: 15.0, output: 75.0 },
  "gemini-2.5-flash": { input: 0.15, output: 0.6 },
  "gemini-2.5-pro": { input: 1.25, output: 10.0 },
  "gemini-2.0-flash": { input: 0.1, output: 0.4 },
  "llama-3.2-3b": { input: 0, output: 0 },
  "llama-3.3-70b": { input: 0, output: 0 },
};

const SORTED_MODEL_KEYS = Object.keys(MODEL_PRICES).sort(
  (a, b) => b.length - a.length
);

function findModelPrice(model: string): ModelPrice | null {
  const normalized = model.trim().toLowerCase();
  if (!normalized) return null;

  if (normalized in MODEL_PRICES) {
    return MODEL_PRICES[normalized];
  }

  for (const key of SORTED_MODEL_KEYS) {
    if (normalized.startsWith(key) || normalized.includes(key)) {
      return MODEL_PRICES[key];
    }
  }

  return null;
}

export function calculateCost(
  model: string | null | undefined,
  tokensIn: number | null | undefined,
  tokensOut: number | null | undefined
): number {
  if (!model) return 0;
  const price = findModelPrice(model);
  if (!price) return 0;

  const inputTokens = Math.max(0, tokensIn ?? 0);
  const outputTokens = Math.max(0, tokensOut ?? 0);

  return (
    (inputTokens * price.input + outputTokens * price.output) / 1_000_000
  );
}
