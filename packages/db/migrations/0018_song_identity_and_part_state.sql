ALTER TABLE "practice_sessions" ADD COLUMN "instrument" text;--> statement-breakpoint
-- One song per audio (29 §4). Songs sharing (user_id, audio_hash) are merged before the key
-- changes: per group a song that can be practised (ready or partial) stays before one that cannot,
-- then the one opened most recently (never-opened ones last, then the newest); the others' loop clips and practice sessions move to it, and the others are deleted with their
-- uploads, analyses and artefact rows (cascade). A moved session keeps the part it was practised
-- on. The deleted songs' objects go the way songs.delete sends them: `delete_prefix` jobs for the
-- node worker, now and again after 30 minutes (CLEANUP_REPEAT_AFTER_S).
CREATE TEMPORARY TABLE song_merge AS
  SELECT id AS song_id, user_id, instrument,
    first_value(id) OVER (
      PARTITION BY user_id, audio_hash
      ORDER BY (status IN ('ready', 'partial')) DESC, last_opened_at DESC NULLS LAST, created_at DESC, id
    ) AS keeper_id
  FROM songs
  WHERE audio_hash IS NOT NULL;--> statement-breakpoint
DELETE FROM song_merge WHERE song_id = keeper_id;--> statement-breakpoint
UPDATE loop_clips c SET song_id = m.keeper_id FROM song_merge m WHERE c.song_id = m.song_id;--> statement-breakpoint
UPDATE practice_sessions p SET song_id = m.keeper_id, instrument = m.instrument
  FROM song_merge m WHERE p.song_id = m.song_id;--> statement-breakpoint
WITH queued AS (
  INSERT INTO jobs (kind, runner, payload, run_after)
  SELECT 'delete_prefix', 'node',
    jsonb_build_object('user_id', m.user_id, 'prefixes', o.prefixes), now() + d.delay
  FROM song_merge m
  CROSS JOIN LATERAL (
    SELECT jsonb_agg(x.prefix) AS prefixes FROM (
      SELECT 'u/' || m.user_id || '/raw/' || u.id || '/' AS prefix FROM uploads u WHERE u.song_id = m.song_id
      UNION ALL
      SELECT 'u/' || m.user_id || '/a/' || a.id || '/' FROM analyses a WHERE a.song_id = m.song_id
    ) x
  ) o
  CROSS JOIN (VALUES (interval '0'), (interval '30 minutes')) AS d(delay)
  WHERE o.prefixes IS NOT NULL
  RETURNING id
)
SELECT pg_notify('jobs_node', id::text) FROM queued;--> statement-breakpoint
DELETE FROM songs s USING song_merge m WHERE s.id = m.song_id;--> statement-breakpoint
DROP TABLE song_merge;--> statement-breakpoint
ALTER TABLE "songs" DROP CONSTRAINT "songs_user_audio_instrument_key";--> statement-breakpoint
ALTER TABLE "songs" ADD CONSTRAINT "songs_user_audio_key" UNIQUE("user_id","audio_hash");--> statement-breakpoint
ALTER TABLE "practice_sessions" ADD CONSTRAINT "practice_sessions_instrument_check" CHECK ("practice_sessions"."instrument" in ('guitar', 'bass', 'piano', 'drums', 'vocals', 'other'));
