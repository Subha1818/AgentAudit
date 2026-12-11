export type CostRange = "24h" | "7d" | "30d" | "all";

export interface CostRunInput {
  id: string;
  agentName: string;
  status: string;
  startedAt: Date | string;
  totalTokens: number;
  totalCostUsd: string | number | null | undefined;
}

export interface CostEventInput {
  runId: string;
  type: string;
  model: string | null;
  tokensIn: number | null;
  tokensOut: number | null;
  costUsd: string | number | null | undefined;
}

export interface CostSummary {
  totalSpendUsd: number;
  totalTokens: number;
  totalRuns: number;
  avgCostPerRunUsd: number;
  wastedSpendUsd: number;
  wastedPct: number;
}

export interface SpendBucket {
  key: string;
  label: string;
  spendUsd: number;
  runs: number;
}

export interface AgentSpendItem {
  agentName: string;
  spendUsd: number;
  tokens: number;
  runs: number;
}

export interface ModelSpendItem {
  model: string;
  spendUsd: number;
  tokens: number;
  calls: number;
}

export interface ExpensiveRunItem {
  id: string;
  agentName: string;
  models: string[];
  totalTokens: number;
  costUsd: number;
  status: string;
  startedAt: Date;
}

const WASTED_STATUSES = new Set(["failed", "killed", "blocked"]);

export function parseCostRange(raw?: string | null): CostRange {
  if (raw === "24h" || raw === "7d" || raw === "30d" || raw === "all") {
    return raw;
  }
  return "7d";
}

export function getRangeStartDate(
  range: CostRange,
  now: Date = new Date()
): Date | null {
  const ms = now.getTime();
  if (range === "24h") return new Date(ms - 24 * 60 * 60 * 1000);
  if (range === "7d") return new Date(ms - 7 * 24 * 60 * 60 * 1000);
  if (range === "30d") return new Date(ms - 30 * 24 * 60 * 60 * 1000);
  return null;
}

export function toNumericCost(val: string | number | null | undefined): number {
  if (val === null || val === undefined || val === "") return 0;
  const num = Number(val);
  return Number.isFinite(num) && num >= 0 ? num : 0;
}

export function computeCostSummary(runs: CostRunInput[]): CostSummary {
  let totalSpendUsd = 0;
  let totalTokens = 0;
  let wastedSpendUsd = 0;

  for (const run of runs) {
    const cost = toNumericCost(run.totalCostUsd);
    totalSpendUsd += cost;
    totalTokens += run.totalTokens || 0;
    if (WASTED_STATUSES.has(run.status)) {
      wastedSpendUsd += cost;
    }
  }

  const totalRuns = runs.length;
  const avgCostPerRunUsd = totalRuns > 0 ? totalSpendUsd / totalRuns : 0;
  const wastedPct =
    totalSpendUsd > 0 ? (wastedSpendUsd / totalSpendUsd) * 100 : 0;

  return {
    totalSpendUsd,
    totalTokens,
    totalRuns,
    avgCostPerRunUsd,
    wastedSpendUsd,
    wastedPct,
  };
}

function utcHourKey(date: Date): string {
  return date.toISOString().slice(0, 13); // YYYY-MM-DDTHH
}

function utcDayKey(date: Date): string {
  return date.toISOString().slice(0, 10); // YYYY-MM-DD
}

export function bucketSpendOverTime(
  runs: CostRunInput[],
  range: CostRange,
  now: Date = new Date()
): SpendBucket[] {
  if (range === "24h") {
    const buckets: SpendBucket[] = [];
    const map = new Map<string, SpendBucket>();
    const startHourMs =
      Math.floor(now.getTime() / (60 * 60 * 1000)) * (60 * 60 * 1000) -
      23 * 60 * 60 * 1000;

    for (let i = 0; i < 24; i++) {
      const d = new Date(startHourMs + i * 60 * 60 * 1000);
      const key = utcHourKey(d);
      const label = `${key.slice(11, 13)}:00`;
      const bucket: SpendBucket = { key, label, spendUsd: 0, runs: 0 };
      buckets.push(bucket);
      map.set(key, bucket);
    }

    for (const run of runs) {
      const d = new Date(run.startedAt);
      if (Number.isNaN(d.getTime())) continue;
      const bucket = map.get(utcHourKey(d));
      if (bucket) {
        bucket.spendUsd += toNumericCost(run.totalCostUsd);
        bucket.runs += 1;
      }
    }

    return buckets;
  }

  // Daily buckets (UTC day keys)
  const buckets: SpendBucket[] = [];
  const map = new Map<string, SpendBucket>();

  let daysCount = range === "7d" ? 7 : range === "30d" ? 30 : 0;
  if (range === "all") {
    if (runs.length === 0) return [];
    let minTime = Infinity;
    for (const r of runs) {
      const t = new Date(r.startedAt).getTime();
      if (!Number.isNaN(t) && t < minTime) minTime = t;
    }
    if (!Number.isFinite(minTime)) return [];
    const todayUtc = Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate()
    );
    const minDate = new Date(minTime);
    const minUtc = Date.UTC(
      minDate.getUTCFullYear(),
      minDate.getUTCMonth(),
      minDate.getUTCDate()
    );
    daysCount = Math.max(
      1,
      Math.min(90, Math.floor((todayUtc - minUtc) / (24 * 60 * 60 * 1000)) + 1)
    );
  }

  const todayUtcMs = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate()
  );

  for (let i = daysCount - 1; i >= 0; i--) {
    const d = new Date(todayUtcMs - i * 24 * 60 * 60 * 1000);
    const key = utcDayKey(d);
    const label = key.slice(5); // MM-DD
    const bucket: SpendBucket = { key, label, spendUsd: 0, runs: 0 };
    buckets.push(bucket);
    map.set(key, bucket);
  }

  for (const run of runs) {
    const d = new Date(run.startedAt);
    if (Number.isNaN(d.getTime())) continue;
    const bucket = map.get(utcDayKey(d));
    if (bucket) {
      bucket.spendUsd += toNumericCost(run.totalCostUsd);
      bucket.runs += 1;
    }
  }

  return buckets;
}

export function aggregateSpendByAgent(runs: CostRunInput[]): AgentSpendItem[] {
  const map = new Map<string, AgentSpendItem>();
  for (const run of runs) {
    const existing = map.get(run.agentName) ?? {
      agentName: run.agentName,
      spendUsd: 0,
      tokens: 0,
      runs: 0,
    };
    existing.spendUsd += toNumericCost(run.totalCostUsd);
    existing.tokens += run.totalTokens || 0;
    existing.runs += 1;
    map.set(run.agentName, existing);
  }

  return Array.from(map.values()).sort(
    (a, b) => b.spendUsd - a.spendUsd || b.tokens - a.tokens
  );
}

export function aggregateSpendByModel(
  events: CostEventInput[]
): ModelSpendItem[] {
  const map = new Map<string, ModelSpendItem>();
  for (const evt of events) {
    if (evt.type !== "llm_call" || !evt.model) continue;
    const existing = map.get(evt.model) ?? {
      model: evt.model,
      spendUsd: 0,
      tokens: 0,
      calls: 0,
    };
    existing.spendUsd += toNumericCost(evt.costUsd);
    existing.tokens += (evt.tokensIn ?? 0) + (evt.tokensOut ?? 0);
    existing.calls += 1;
    map.set(evt.model, existing);
  }

  return Array.from(map.values()).sort(
    (a, b) => b.spendUsd - a.spendUsd || b.tokens - a.tokens
  );
}

export function topExpensiveRuns(
  runs: CostRunInput[],
  events: CostEventInput[],
  limit = 10
): ExpensiveRunItem[] {
  const modelsByRun = new Map<string, Set<string>>();
  for (const evt of events) {
    if (evt.type === "llm_call" && evt.model) {
      const set = modelsByRun.get(evt.runId) ?? new Set<string>();
      set.add(evt.model);
      modelsByRun.set(evt.runId, set);
    }
  }

  return runs
    .map((r) => ({
      id: r.id,
      agentName: r.agentName,
      models: Array.from(modelsByRun.get(r.id) ?? []),
      totalTokens: r.totalTokens || 0,
      costUsd: toNumericCost(r.totalCostUsd),
      status: r.status,
      startedAt: new Date(r.startedAt),
    }))
    .sort(
      (a, b) =>
        b.costUsd - a.costUsd ||
        b.totalTokens - a.totalTokens ||
        b.startedAt.getTime() - a.startedAt.getTime()
    )
    .slice(0, limit);
}
