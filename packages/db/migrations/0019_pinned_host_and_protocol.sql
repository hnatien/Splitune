ALTER TABLE "jobs" ADD COLUMN "pinned_host" text;--> statement-breakpoint
ALTER TABLE "jobs" ADD COLUMN "protocol" integer DEFAULT 1 NOT NULL;