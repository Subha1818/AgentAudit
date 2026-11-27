ALTER TABLE "events" ADD COLUMN "model" text;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "client_event_id" text;--> statement-breakpoint
CREATE UNIQUE INDEX "events_run_client_event_idx" ON "events" USING btree ("run_id","client_event_id");