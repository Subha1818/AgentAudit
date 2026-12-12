export type RunStatus =
  | "running"
  | "success"
  | "failed"
  | "blocked"
  | "killed";

export type EventType =
  | "run_start"
  | "run_end"
  | "llm_call"
  | "tool_call"
  | "error";

export type GuardFailMode = "open" | "closed";

export interface ApprovalPendingInfo {
  runId: string;
  callId: string;
  approvalId: string;
  toolName: string;
  reason?: string;
  riskScore?: number;
}

export interface AgentAuditOptions {
  apiKey: string;
  baseUrl?: string;
  agentName: string;
  flushIntervalMs?: number;
  debug?: boolean;
  failMode?: GuardFailMode;
  approvalTimeoutMs?: number;
  onApprovalPending?: (info: ApprovalPendingInfo) => void;
}

export interface StartRunOptions {
  goal?: string;
  metadata?: Record<string, unknown>;
}

export interface LlmCallOptions {
  name: string;
  model: string;
  input?: unknown;
  output?: unknown;
  tokensIn?: number;
  tokensOut?: number;
  durationMs?: number;
}

export interface ToolCallOptions {
  skipGuard?: boolean;
}

export interface EndRunOptions {
  error?: unknown;
}

export interface IngestEvent {
  id: string;
  type: EventType;
  name: string;
  input?: unknown;
  output?: unknown;
  durationMs?: number;
  tokensIn?: number;
  tokensOut?: number;
  model?: string;
  timestamp: string;
  status?: "success" | "failed" | "blocked";
  metadata?: Record<string, unknown>;
}

interface QueuedBatchItem {
  run: AgentRun;
  event: IngestEvent;
}

interface GuardResponse {
  decision: "allow" | "pending" | "block" | "killed";
  approvalId?: string;
  reason?: string;
  riskScore?: number;
}

interface ApprovalPollResponse {
  status: "pending" | "approved" | "denied" | "expired";
  runStatus?: RunStatus;
  reason?: string;
}

export class RunKilledError extends Error {
  public readonly runId: string;

  constructor(runId: string, message?: string) {
    super(message ?? `Run ${runId} was killed by AgentAudit`);
    this.name = "RunKilledError";
    this.runId = runId;
  }
}

export class ToolBlockedError extends Error {
  public readonly toolName: string;
  public readonly reason: string;
  public readonly status: "denied" | "expired" | "blocked";

  constructor(
    toolName: string,
    reason: string,
    status: "denied" | "expired" | "blocked" = "blocked"
  ) {
    super(`Tool "${toolName}" ${status}: ${reason}`);
    this.name = "ToolBlockedError";
    this.toolName = toolName;
    this.reason = reason;
    this.status = status;
  }
}

function serializeError(err: unknown): Record<string, unknown> {
  if (err instanceof Error) {
    return {
      name: err.name,
      message: err.message,
      stack: err.stack,
    };
  }
  return { message: String(err) };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseRetryAfterMs(headers: Headers, fallbackMs: number): number {
  const raw = headers.get("retry-after");
  if (!raw) return fallbackMs;
  const seconds = Number(raw);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.min(seconds * 1000, 60_000);
  }
  const dateMs = Date.parse(raw);
  if (!Number.isNaN(dateMs)) {
    return Math.min(Math.max(0, dateMs - Date.now()), 60_000);
  }
  return fallbackMs;
}

const MAX_BATCH_SIZE = 50;
const MAX_RETRIES = 3;
const BASE_BACKOFF_MS = 200;
const APPROVAL_POLL_INTERVAL_MS = 1000;
const DEFAULT_APPROVAL_TIMEOUT_MS = 300_000;

export class AgentRun {
  public readonly id: string;
  public readonly agentName: string;
  public readonly metadata?: Record<string, unknown>;

  private _status: RunStatus = "running";
  private _ended = false;
  private readonly client: AgentAudit;

  constructor(
    client: AgentAudit,
    id: string,
    agentName: string,
    metadata?: Record<string, unknown>
  ) {
    this.client = client;
    this.id = id;
    this.agentName = agentName;
    this.metadata = metadata;
  }

  public get status(): RunStatus {
    return this._status;
  }

  public get isKilled(): boolean {
    return this._status === "killed";
  }

  /** @internal */
  public _setStatus(status: RunStatus): void {
    this._status = status;
  }

  private assertNotKilled(): void {
    if (this.isKilled) {
      throw new RunKilledError(this.id);
    }
  }

  public async llm(options: LlmCallOptions): Promise<void> {
    this.assertNotKilled();

    this.client._enqueue(this, {
      id: globalThis.crypto.randomUUID(),
      type: "llm_call",
      name: options.name,
      model: options.model,
      input: options.input,
      output: options.output,
      tokensIn: options.tokensIn,
      tokensOut: options.tokensOut,
      durationMs: options.durationMs,
      timestamp: new Date().toISOString(),
    });
  }

  public async tool<TInput, TOutput>(
    name: string,
    input: TInput,
    fn: (input: TInput) => Promise<TOutput> | TOutput,
    opts?: ToolCallOptions
  ): Promise<TOutput> {
    this.assertNotKilled();

    let approvalMetadata:
      | { approval: { id: string; status: string; waitedMs: number } }
      | undefined;

    if (!opts?.skipGuard) {
      // Flush buffered events first so the guard sees up-to-date run context and ordering is preserved
      await this.client.flush();
      this.assertNotKilled();

      const callId = globalThis.crypto.randomUUID();
      const guardResult = await this.client._checkGuard(this, callId, name, input);

      if (guardResult) {
        if (guardResult.decision === "killed") {
          this._setStatus("killed");
          throw new RunKilledError(this.id);
        }

        if (guardResult.decision === "block") {
          throw new ToolBlockedError(
            name,
            guardResult.reason ?? "Blocked by policy",
            "blocked"
          );
        }

        if (guardResult.decision === "pending" && guardResult.approvalId) {
          const approvalId = guardResult.approvalId;
          const waitStarted = Date.now();

          if (this.client._onApprovalPending) {
            this.client._onApprovalPending({
              runId: this.id,
              callId,
              approvalId,
              toolName: name,
              reason: guardResult.reason,
              riskScore: guardResult.riskScore,
            });
          }

          const pollResult = await this.client._waitForApproval(
            this,
            approvalId,
            name
          );
          const waitedMs = Date.now() - waitStarted;
          approvalMetadata = {
            approval: {
              id: approvalId,
              status: pollResult.status,
              waitedMs,
            },
          };
        }
      }
    }

    const started = Date.now();
    try {
      const result = await fn(input);
      const durationMs = Date.now() - started;

      this.client._enqueue(this, {
        id: globalThis.crypto.randomUUID(),
        type: "tool_call",
        name,
        input,
        output: result,
        durationMs,
        status: "success",
        timestamp: new Date().toISOString(),
        ...(approvalMetadata ? { metadata: approvalMetadata } : {}),
      });

      return result;
    } catch (err) {
      const durationMs = Date.now() - started;
      const serialized = serializeError(err);

      this.client._enqueue(this, {
        id: globalThis.crypto.randomUUID(),
        type: "tool_call",
        name,
        input,
        output: serialized,
        durationMs,
        status: "failed",
        timestamp: new Date().toISOString(),
        ...(approvalMetadata ? { metadata: approvalMetadata } : {}),
      });

      this.client._enqueue(this, {
        id: globalThis.crypto.randomUUID(),
        type: "error",
        name: `${name}:error`,
        input,
        output: serialized,
        durationMs,
        timestamp: new Date().toISOString(),
      });

      throw err;
    }
  }

  public async end(
    status: "success" | "failed" | "blocked",
    options?: EndRunOptions
  ): Promise<void> {
    if (this._ended) {
      await this.client.flush();
      return;
    }
    this._ended = true;

    this.client._enqueue(this, {
      id: globalThis.crypto.randomUUID(),
      type: "run_end",
      name: "run_end",
      status,
      output:
        options?.error !== undefined
          ? { error: serializeError(options.error) }
          : undefined,
      timestamp: new Date().toISOString(),
    });

    await this.client.flush();
    this.client._onRunEnded(this.id);
  }
}

export class AgentAudit {
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly agentName: string;
  private readonly flushIntervalMs: number;
  private readonly debug: boolean;
  private readonly failMode: GuardFailMode;
  private readonly approvalTimeoutMs: number;

  /** @internal */
  public readonly _onApprovalPending?: (info: ApprovalPendingInfo) => void;

  private queue: QueuedBatchItem[] = [];
  private activeRuns = new Set<string>();
  private timer: ReturnType<typeof setInterval> | null = null;
  private flushChain: Promise<void> = Promise.resolve();
  private hasWarned401 = false;
  private beforeExitRegistered = false;

  constructor(options: AgentAuditOptions) {
    this.apiKey = options.apiKey;
    this.baseUrl = (options.baseUrl ?? "http://localhost:3000").replace(
      /\/+$/,
      ""
    );
    this.agentName = options.agentName;
    this.flushIntervalMs = options.flushIntervalMs ?? 1000;
    this.debug = options.debug ?? false;
    this.failMode = options.failMode ?? "open";
    this.approvalTimeoutMs =
      options.approvalTimeoutMs ?? DEFAULT_APPROVAL_TIMEOUT_MS;
    this._onApprovalPending = options.onApprovalPending;
  }

  public startRun(options?: StartRunOptions): AgentRun {
    const runId = globalThis.crypto.randomUUID();
    const run = new AgentRun(this, runId, this.agentName, options?.metadata);
    this.activeRuns.add(runId);

    this.ensureTimer();
    this.ensureBeforeExit();

    this._enqueue(run, {
      id: globalThis.crypto.randomUUID(),
      type: "run_start",
      name: "run_start",
      input: options?.goal ? { goal: options.goal } : undefined,
      timestamp: new Date().toISOString(),
    });

    return run;
  }

  /** @internal */
  public _enqueue(run: AgentRun, event: IngestEvent): void {
    this.queue.push({ run, event });
    if (this.queue.length >= MAX_BATCH_SIZE) {
      void this.flush();
    }
  }

  /** @internal */
  public _onRunEnded(runId: string): void {
    this.activeRuns.delete(runId);
    if (this.activeRuns.size === 0 && this.queue.length === 0 && this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  /** @internal */
  public async _checkGuard(
    run: AgentRun,
    callId: string,
    toolName: string,
    input: unknown
  ): Promise<GuardResponse | null> {
    const url = `${this.baseUrl}/api/v1/guard`;
    const body = JSON.stringify({
      runId: run.id,
      callId,
      toolName,
      input,
      agentName: run.agentName,
    });

    for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
      try {
        const res = await fetch(url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${this.apiKey}`,
          },
          body,
        });

        if (res.ok) {
          return (await res.json()) as GuardResponse;
        }

        if (res.status === 401) {
          if (!this.hasWarned401) {
            this.hasWarned401 = true;
            console.warn("Invalid AgentAudit API key");
          }
          return this.handleGuardFailure(toolName, "Invalid AgentAudit API key");
        }

        if ((res.status === 429 || res.status >= 500) && attempt < MAX_RETRIES) {
          const backoffMs = BASE_BACKOFF_MS * Math.pow(2, attempt);
          const delayMs =
            res.status === 429
              ? parseRetryAfterMs(res.headers, backoffMs)
              : backoffMs;
          await sleep(delayMs);
          continue;
        }

        return this.handleGuardFailure(
          toolName,
          `Guard request failed with HTTP ${res.status}`
        );
      } catch (err) {
        if (attempt < MAX_RETRIES) {
          await sleep(BASE_BACKOFF_MS * Math.pow(2, attempt));
          continue;
        }
        const message = err instanceof Error ? err.message : String(err);
        return this.handleGuardFailure(
          toolName,
          `Guard request failed: ${message}`
        );
      }
    }

    return this.handleGuardFailure(toolName, "Guard request failed after retries");
  }

  private handleGuardFailure(toolName: string, reason: string): null {
    if (this.failMode === "closed") {
      throw new ToolBlockedError(toolName, reason, "blocked");
    }
    console.warn(`[AgentAudit] Guard check failed (failMode=open): ${reason}`);
    return null;
  }

  /** @internal */
  public async _waitForApproval(
    run: AgentRun,
    approvalId: string,
    toolName: string
  ): Promise<ApprovalPollResponse> {
    const url = `${this.baseUrl}/api/v1/approvals/${approvalId}`;
    const deadline = Date.now() + this.approvalTimeoutMs;

    while (Date.now() < deadline) {
      await sleep(APPROVAL_POLL_INTERVAL_MS);

      try {
        const res = await fetch(url, {
          method: "GET",
          headers: {
            Authorization: `Bearer ${this.apiKey}`,
          },
        });

        if (res.status === 401) {
          if (!this.hasWarned401) {
            this.hasWarned401 = true;
            console.warn("Invalid AgentAudit API key");
          }
          if (this.failMode === "closed") {
            throw new ToolBlockedError(toolName, "Unauthorized", "blocked");
          }
          return { status: "approved" };
        }

        if (!res.ok) {
          if (res.status === 429) {
            const delayMs = Math.max(
              0,
              Math.min(
                parseRetryAfterMs(res.headers, APPROVAL_POLL_INTERVAL_MS),
                deadline - Date.now()
              )
            );
            if (delayMs > 0) {
              await sleep(delayMs);
            }
            continue;
          }
          if (this.debug) {
            console.warn(
              `[AgentAudit] Approval poll returned HTTP ${res.status}`
            );
          }
          continue;
        }

        const data = (await res.json()) as ApprovalPollResponse;
        if (data.runStatus) {
          run._setStatus(data.runStatus);
        }

        if (data.runStatus === "killed") {
          throw new RunKilledError(run.id);
        }

        if (data.status === "approved") {
          return data;
        }

        if (data.status === "denied" || data.status === "expired") {
          throw new ToolBlockedError(
            toolName,
            data.reason ?? `Approval ${data.status}`,
            data.status
          );
        }
      } catch (err) {
        if (err instanceof RunKilledError || err instanceof ToolBlockedError) {
          throw err;
        }
        if (this.debug) {
          console.warn("[AgentAudit] Approval poll error:", err);
        }
      }
    }

    throw new ToolBlockedError(
      toolName,
      `Approval timed out after ${this.approvalTimeoutMs}ms`,
      "expired"
    );
  }

  private ensureTimer(): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      if (this.queue.length > 0) {
        void this.flush();
      }
    }, this.flushIntervalMs);
    if (typeof this.timer.unref === "function") {
      this.timer.unref();
    }
  }

  private ensureBeforeExit(): void {
    if (this.beforeExitRegistered) return;
    if (typeof process === "undefined" || typeof process.on !== "function") {
      return;
    }
    this.beforeExitRegistered = true;
    process.on("beforeExit", () => {
      if (this.queue.length > 0) {
        void this.flush();
      }
    });
  }

  public flush(): Promise<void> {
    this.flushChain = this.flushChain
      .then(() => this.drainQueue())
      .catch((err) => {
        if (this.debug) {
          console.warn("[AgentAudit] Flush error:", err);
        }
      });
    return this.flushChain;
  }

  private async drainQueue(): Promise<void> {
    while (this.queue.length > 0) {
      const firstRun = this.queue[0].run;
      let count = 0;
      while (
        count < this.queue.length &&
        count < MAX_BATCH_SIZE &&
        this.queue[count].run.id === firstRun.id
      ) {
        count++;
      }

      const batch = this.queue.splice(0, count);
      const events = batch.map((item) => item.event);
      await this.sendBatch(firstRun, events);
    }
  }

  private async sendBatch(run: AgentRun, events: IngestEvent[]): Promise<void> {
    const url = `${this.baseUrl}/api/v1/ingest`;
    const body = JSON.stringify({
      runId: run.id,
      agentName: run.agentName,
      metadata: run.metadata,
      events,
    });

    for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
      try {
        const res = await fetch(url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${this.apiKey}`,
          },
          body,
        });

        if (res.ok) {
          const data = (await res.json()) as { runStatus?: RunStatus };
          if (data?.runStatus) {
            run._setStatus(data.runStatus);
          }
          return;
        }

        if (res.status === 401) {
          if (!this.hasWarned401) {
            this.hasWarned401 = true;
            console.warn("Invalid AgentAudit API key");
          }
          return;
        }

        if (res.status === 429 || res.status >= 500) {
          if (attempt < MAX_RETRIES) {
            const backoffMs = BASE_BACKOFF_MS * Math.pow(2, attempt);
            const delayMs =
              res.status === 429
                ? parseRetryAfterMs(res.headers, backoffMs)
                : backoffMs;
            await sleep(delayMs);
            continue;
          }
          if (this.debug) {
            console.warn(
              `[AgentAudit] Dropped batch of ${events.length} events after HTTP ${res.status}`
            );
          }
          return;
        }

        if (this.debug) {
          console.warn(
            `[AgentAudit] Dropped batch of ${events.length} events (HTTP ${res.status})`
          );
        }
        return;
      } catch (err) {
        if (attempt < MAX_RETRIES) {
          await sleep(BASE_BACKOFF_MS * Math.pow(2, attempt));
          continue;
        }
        if (this.debug) {
          console.warn(
            `[AgentAudit] Dropped batch of ${events.length} events due to network error:`,
            err
          );
        }
        return;
      }
    }
  }
}
