ALTER TABLE "stage_runs" ADD COLUMN "metrics" jsonb;--> statement-breakpoint
ALTER TABLE "worker_heartbeats" ADD COLUMN "protocol" integer DEFAULT 1 NOT NULL;