ALTER TABLE "analyses" ALTER COLUMN "requested_instrument" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "analyses" ADD COLUMN "part_views" jsonb;--> statement-breakpoint

-- Song-level analysis (29 §4): requested_instrument is null for an analysis of every part, and
-- finalize (node worker) writes each listed part's view beside the analysis' end state.
GRANT UPDATE (part_views) ON analyses TO node_worker;
