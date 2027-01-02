---
title: Observability, product analytics and experiments
---

# Observability, product analytics and experiments

Everything is free and self-hosted (`25-personal-mode.md`); there is no hosted error tracker, analytics service or pager. Cost alerts are compute-time alerts (queue length, minutes per analysis).

## 1. Telemetry stack
| Signal | Built as |
|---|---|
| **Logs** | One JSON object per line: pino on stdout in the API (`apps/api/src/logger.ts`), `apps/node-worker/src/log.ts` on stdout, and Python's `logging` with a JSON formatter on stderr in the ML worker (`splitune_ml_core/logs.py`). `app`'s go to Railway; the workers' go to files on their machines (`25` §6). |
| Traces | `@splitune/analytics/tracing` starts an OTLP/HTTP tracer only when `OTEL_EXPORTER_OTLP_ENDPOINT` is set: an API span per request, a node worker span per job and lifecycle run (with `analysis_id`). The ML worker is not traced; its logs carry `analysis_id`. |
| Product events | `analytics_events` table via the typed tracker; there is no autocapture. |
| Health | `/internal/health`; the daily digest (below) reports problems. |

- **What a log line may hold:** ids, stages, timings and machine error codes, never user content. The ML worker redacts every URL, because presigned URLs are credentials.
- **API request logs** carry the path without its query string (OAuth codes and presigned signatures live there) and `user_hash`, a salted HMAC of the user id. Headers and bodies are never logged; `cookie`, `authorization` and `url` are redacted.
- **Local trace backend:** `docker compose -f infra/docker-compose.yml --profile observability up -d` runs `grafana/otel-lgtm` (Grafana :3001, OTLP :4317/:4318) with a provisioned Postgres datasource and the dashboards of `infra/grafana`.

**Daily digest** (node worker, at `DIGEST_AT`; `apps/node-worker/src/digest.ts`): finished analyses, sizes with growth, and these problems:
- failed jobs, by kind and code, and lifecycle jobs whose last run failed;
- a runner whose oldest runnable job waited over 30 min;
- a worker without a heartbeat for over 2 min;
- online workers that run different code versions;
- no database dump ever finished, or the last run finished over 48 h ago. This is read from `schedule_runs`, so a worker without `PG_DUMP_DIR` reports it too;
- the bucket at 80% or more of the R2 10 GB-month free tier.

It also counts analyses that waited for an offline worker (from `analysis.waiting` events). The result goes to `schedule_runs.last_result` and, when `problems > 0`, to a `daily digest has problems` warning log. It is emailed only with `DIGEST_EMAIL_TO` (needs SMTP).

## 2. Event taxonomy
The schemas in `packages/contracts/src/api/analytics.ts` are the source of truth for events and props: `AnalyticsEvent` (browser, `POST /v1/events`) and `ServerAnalyticsEvent` (API, and the node worker after finalize).
- **Props are allow-listed by the schemas:** undeclared props are stripped, machine codes and `model_id@version` are regex-checked, and a test bans identifying prop names.
- **Sending is best effort:** `createTracker()` of `@splitune/analytics` sends batches of at most 20. The web queues in `lib/track.ts`; the sender (`lib/telemetry.ts`) attaches after first render and uses a keepalive `fetch`, flushed when the page is hidden.
- `browser` is derived from the user agent for reporting only (`24`'s no-UA-sniffing rule is about behaviour).

Events that feed a target:
| Event | Feeds |
|---|---|
| `first_isolated_playback` | Time to first isolated playback. Target p50 ≤ 60 s for uploads; not met, because practice opens after the whole analysis (`29` §6): 88.5 s on the PC, an estimated 4–4.5 min on the Mac. |
| `first_loop_reduced_speed` | Time to first slowed loop, target p50 ≤ 5 min |
| `loop_created`, `loop_pass_completed` | Loop completions, clean passes, share by touch, keyboard and pedal |
| `part_switched` | Share of practised songs with a switch and common pairs; `song_ready` is false on an older part-level analysis |
| `upload_*`, `link_import_started` | Import success, target ≥ 95% (URL import success comes from `url_import` stage runs) |
| `analysis_requested`, `analysis_stage_completed`, `analysis_done` | Usage, pipeline latency, fallback rate |
| `correction_made`, `wrong_reported` | Correction rate per 100 displayed notes/chords, per `model_id@version` |
| `paywall_viewed`, `upgrade_clicked`, `checkout_completed`, `subscription_cancelled` | Conversion, retention |
| `display_settings_changed` | Validates display defaults (`26`) |
| `audio_underrun` | Audio health (`preset` is the engine tier) |
| `in_app_browser_banner_viewed`, `capability_probe` | Browser compatibility (`24`); `output_latency_ms` is null (no AudioContext before a gesture) |

**Pseudonymous key:** `analytics_events.user_hash` = HMAC-SHA-256(`ANALYTICS_SALT`, user id), truncated, and null for visitors. The API and the node worker share the salt, so account deletion can remove a user's events by hash.

**Practice success metric** (`12` §5): `first_clean_pass_next_session`, the speed of the first clean pass of a later day's first session beside the earlier day's best clean pass. `nextSessionRetention` (`apps/web/app/features/practice/model/progress-metrics.ts`) computes it from `GET /v1/progress`; there is no event.
**Gap:** only its unit test calls it, so the metric is not shown anywhere.

## 3. Dashboards
- 13 views in schema `dashboards` (migrations), readable only by role `dashboard_reader` and `maintenance`. They aggregate and expose no titles, emails, keys or user ids.
- Five Grafana dashboards in `infra/grafana` read them; `pnpm --filter @splitune/db seed:dashboards` seeds a synthetic week locally.
- Targets: ≥ 60% reach a slowed loop in session 1; analysis failure rate ≤ 2%; guitar chords-only fallback ≤ 40%, bass ≤ 20%.

## 4. Alert thresholds
No pager. These are what the digest and dashboards are read against: analysis failure rate over 5% in 30 min; p50 full analysis over 120 s; beat grid p50 over 15 s; underrun rate per browser doubling week over week; lifecycle job failures.

## 5. Flags and experiments
- `FLAGS` in `packages/contracts/src/api/flags.ts` holds every flag and its default. A `feature_flags` row wins over the default, so a row set to false is the kill switch. `createFlags()` in the API caches for 30 s; `/v1/me` returns every declared flag evaluated. Limits also read flags (`14` §2).
- `v1.mic_scoring` and `v1.export` are off because they are not built.
- `v1.drums` plans `notes.drums` and opens the drum grid and staff. Success metric: among drums analyses, the share whose recommended view is `drum_grid` (not `chords_only`), with the drums correction and report rate, per `model_id@version`. Pull the flag if drums' report rate exceeds guitar's.
- No experiment framework or fake-door test is built.

## 6. Privacy rules for telemetry
- Pseudonymous ids only. Events never contain emails, titles, file names, YouTube ids, audio or audio-derived features.
- Analytics must fail closed: the app works when blocked.
- Retention: `analytics_events` 12 months (`15` §3); logs per Railway.

## Open questions
- Whether self-assessment (clean pass) correlates with expert ratings: sample in beta.
