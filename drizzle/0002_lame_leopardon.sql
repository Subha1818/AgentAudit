ALTER TABLE "incidents" ADD COLUMN "dedupe_key" text NOT NULL;--> statement-breakpoint
ALTER TABLE "incidents" ADD COLUMN "evidence" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "incidents" ADD COLUMN "resolved_at" timestamp;--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "risk_score" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "incidents_run_dedupe_idx" ON "incidents" USING btree ("run_id","dedupe_key");