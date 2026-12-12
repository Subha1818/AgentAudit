import {
  pgTable,
  text,
  timestamp,
  uuid,
  integer,
  numeric,
  jsonb,
  boolean,
  primaryKey,
  index,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import type { AdapterAccountType } from "next-auth/adapters";

// ==========================================
// Auth.js v5 Tables
// ==========================================

export const users = pgTable("user", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  name: text("name"),
  email: text("email").unique(),
  emailVerified: timestamp("emailVerified", { mode: "date" }),
  image: text("image"),
});

export const accounts = pgTable(
  "account",
  {
    userId: text("userId")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    type: text("type").$type<AdapterAccountType>().notNull(),
    provider: text("provider").notNull(),
    providerAccountId: text("providerAccountId").notNull(),
    refresh_token: text("refresh_token"),
    access_token: text("access_token"),
    expires_at: integer("expires_at"),
    token_type: text("token_type"),
    scope: text("scope"),
    id_token: text("id_token"),
    session_state: text("session_state"),
  },
  (account) => [
    primaryKey({
      columns: [account.provider, account.providerAccountId],
    }),
  ]
);

export const sessions = pgTable("session", {
  sessionToken: text("sessionToken").primaryKey(),
  userId: text("userId")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  expires: timestamp("expires", { mode: "date" }).notNull(),
});

export const verificationTokens = pgTable(
  "verificationToken",
  {
    identifier: text("identifier").notNull(),
    token: text("token").notNull(),
    expires: timestamp("expires", { mode: "date" }).notNull(),
  },
  (verificationToken) => [
    primaryKey({
      columns: [verificationToken.identifier, verificationToken.token],
    }),
  ]
);

// ==========================================
// AgentAudit Application Tables
// ==========================================

export const projects = pgTable("projects", {
  id: uuid("id").defaultRandom().primaryKey(),
  ownerId: text("owner_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  hardCostLimitUsd: numeric("hard_cost_limit_usd", {
    precision: 12,
    scale: 6,
  }),
  createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
});

export const apiKeys = pgTable("api_keys", {
  id: uuid("id").defaultRandom().primaryKey(),
  projectId: uuid("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  keyHash: text("key_hash").notNull().unique(),
  keyPrefix: text("key_prefix").notNull(),
  lastUsedAt: timestamp("last_used_at", { mode: "date" }),
  revokedAt: timestamp("revoked_at", { mode: "date" }),
  createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
});

export const runs = pgTable(
  "runs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    agentName: text("agent_name").notNull(),
    status: text("status", {
      enum: ["running", "success", "failed", "blocked", "killed"],
    })
      .notNull()
      .default("running"),
    startedAt: timestamp("started_at", { mode: "date" }).defaultNow().notNull(),
    endedAt: timestamp("ended_at", { mode: "date" }),
    totalTokens: integer("total_tokens").default(0).notNull(),
    totalCostUsd: numeric("total_cost_usd", { precision: 12, scale: 6 })
      .default("0")
      .notNull(),
    riskScore: integer("risk_score").default(0).notNull(),
    metadata: jsonb("metadata"),
  },
  (table) => [index("runs_project_started_idx").on(table.projectId, table.startedAt)]
);

export const events = pgTable(
  "events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    runId: uuid("run_id")
      .notNull()
      .references(() => runs.id, { onDelete: "cascade" }),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    type: text("type", {
      enum: [
        "run_start",
        "run_end",
        "llm_call",
        "tool_call",
        "error",
        "approval_request",
      ],
    }).notNull(),
    name: text("name").notNull(),
    model: text("model"),
    clientEventId: text("client_event_id"),
    input: jsonb("input"),
    output: jsonb("output"),
    durationMs: integer("duration_ms"),
    tokensIn: integer("tokens_in"),
    tokensOut: integer("tokens_out"),
    costUsd: numeric("cost_usd", { precision: 12, scale: 6 }),
    riskScore: integer("risk_score").default(0).notNull(),
    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => [
    index("events_run_created_idx").on(table.runId, table.createdAt),
    uniqueIndex("events_run_client_event_idx").on(
      table.runId,
      table.clientEventId
    ),
  ]
);

export const incidents = pgTable(
  "incidents",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    runId: uuid("run_id")
      .notNull()
      .references(() => runs.id, { onDelete: "cascade" }),
    type: text("type").notNull(),
    severity: text("severity", {
      enum: ["low", "medium", "high", "critical"],
    }).notNull(),
    title: text("title").notNull(),
    details: jsonb("details"),
    status: text("status", { enum: ["open", "resolved"] })
      .notNull()
      .default("open"),
    dedupeKey: text("dedupe_key").notNull(),
    evidence: jsonb("evidence").$type<string[]>().default([]).notNull(),
    aiSummary: text("ai_summary"),
    aiAnalysis: jsonb("ai_analysis"),
    aiModel: text("ai_model"),
    aiGeneratedAt: timestamp("ai_generated_at", { mode: "date" }),
    resolvedAt: timestamp("resolved_at", { mode: "date" }),
    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => [
    index("incidents_project_status_idx").on(table.projectId, table.status),
    uniqueIndex("incidents_run_dedupe_idx").on(table.runId, table.dedupeKey),
  ]
);

export const policies = pgTable(
  "policies",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    toolPattern: text("tool_pattern").notNull(),
    action: text("action", {
      enum: ["allow", "require_approval", "block"],
    }).notNull(),
    enabled: boolean("enabled").default(true).notNull(),
    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("policies_project_tool_pattern_idx").on(
      table.projectId,
      table.toolPattern
    ),
  ]
);

export const approvals = pgTable(
  "approvals",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    runId: uuid("run_id")
      .notNull()
      .references(() => runs.id, { onDelete: "cascade" }),
    clientCallId: text("client_call_id"),
    toolName: text("tool_name").notNull(),
    toolInput: jsonb("tool_input"),
    reason: text("reason"),
    riskScore: integer("risk_score").default(0).notNull(),
    status: text("status", {
      enum: ["pending", "approved", "denied", "expired"],
    })
      .notNull()
      .default("pending"),
    decidedBy: text("decided_by").references(() => users.id, {
      onDelete: "set null",
    }),
    expiresAt: timestamp("expires_at", { mode: "date" }),
    createdAt: timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
    decidedAt: timestamp("decided_at", { mode: "date" }),
  },
  (table) => [
    index("approvals_project_status_idx").on(table.projectId, table.status),
    uniqueIndex("approvals_run_client_call_idx").on(
      table.runId,
      table.clientCallId
    ),
  ]
);

export const rateLimits = pgTable(
  "rate_limits",
  {
    keyId: uuid("key_id")
      .notNull()
      .references(() => apiKeys.id, { onDelete: "cascade" }),
    windowStart: timestamp("window_start", { mode: "date" }).notNull(),
    count: integer("count").default(0).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.keyId, table.windowStart] }),
    index("rate_limits_window_start_idx").on(table.windowStart),
  ]
);
