---
title: Observability, product analytics and experiments
---

# Observability, product analytics and experiments

Everything is free and self-hosted (`25-personal-mode.md`); there is no hosted error tracker, analytics service or pager. Errors and logs go to Railway logs; analytics to the `analytics_events` Postgres table; dashboards to Grafana or SQL; flags to the `feature_flags` table. Cost alerts are compute-time alerts (queue length, minutes per analysis).

## 1. Telemetry stack
| Signal | Built as |
|---|---|
| Logs | Structured JSON on stdout: pino in the API (`apps/api/src/logger.ts`), structlog in the ML worker. Fields: `analysis_id`, `stage`, `user_hash` (salted HMAC of the user id), `error_code`, timings. Request logs carry the path without its query string (OAuth codes and presigned signatures live there); headers and bodies are never logged; `cookie`, `authorization` and `url` are redacted. |
| Traces | `@splitune/analytics/tracing` starts an OTLP/HTTP tracer only when `OTEL_EXPORTER_OTLP_ENDPOINT` is set: API span per request, node worker span per job and lifecycle run (with `analysis_id`). The Python ML worker is not traced (its logs carry `analysis_id`). Local backend: `docker compose -f infra/docker-compose.yml --profile observability up -d` runs `grafana/otel-lgtm` (Grafana :3001, OTLP :4317/:4318) with a provisioned Postgres datasource and dashboards from `infra/grafana`. |
| Product events | `analytics_events` via the typed tracker; autocapture does not exist. |
| Health | `/internal/health`; the daily digest (below) reports problems. |

**Daily digest** (node worker, SMTP, `DIGEST_EMAIL_TO`, at `DIGEST_AT`): finished analyses by status, failed jobs by kind/code, failed lifecycle runs, runnable backlog per runner, workers offline over 2 min and analyses that waited for one (approximated by heartbeat age and `analysis.waiting` events), database/bucket/ML-cache/dump sizes with growth, bucket against the R2 10 GB-month free tier (80% or more counts as a problem).

## 2. Event taxonomy
Schemas are the source of truth: `AnalyticsEvent` (browser, `POST /v1/events`) and `ServerAnalyticsEvent` (API: `analysis_requested`, `checkout_completed`, `subscription_cancelled`; node worker after finalize: `analysis_stage_completed` per stage run, `analysis_done`) in `packages/contracts/src/api/analytics.ts`. The schemas live in contracts because the endpoint crosses a process boundary; `@splitune/analytics` holds the typed `createTracker()` (batch of at most 20, best effort).
- Props are allow-listed by the schemas (undeclared props are stripped; machine codes and `model_id@version` are regex-checked); a test bans identifying prop names. Events never contain audio, titles, file names, emails or YouTube ids.
- The web queues in `lib/track.ts`; the sender (`lib/telemetry.ts`) attaches after first render and sends with a keepalive `fetch`, flushed when the page is hidden. `browser` is derived from the user agent for reporting only (`24`'s no-UA-sniffing rule is about behaviour).

Events that feed a target:
| Event | Feeds |
|---|---|
| `first_isolated_playback {ms_since_song_selected, source}` | Time to first isolated playback. Target p50 ≤ 60 s for uploads; not met, because practice opens after the whole analysis (`29` §6): 88.5 s on the PC, an estimated 4–4.5 min on the Mac. |
| `first_loop_reduced_speed {ms_since_landing, tempo_pct}` | Time to first slowed loop, target p50 ≤ 5 min |
| `loop_created`, `loop_pass_completed {tempo_pct, outcome}` | Loop completions, clean passes (`input_mode` is `touch\|keyboard\|pedal`; `loop_created.method` adds `clip`) |
| `part_switched {from, to, song_ready}` | Share of practised songs with a switch and common pairs; `song_ready` is false on an older part-level analysis |
| `upload_*`, `link_import_started` | Import success, target ≥ 95% (URL import success comes from `url_import` stage runs) |
| `analysis_requested`, `analysis_stage_completed`, `analysis_done` | Usage, pipeline latency, fallback rate |
| `correction_made`, `wrong_reported` | Correction rate per 100 displayed notes/chords, per `model_id@version` |
| `paywall_viewed`, `upgrade_clicked`, `checkout_completed`, `subscription_cancelled` | Conversion, retention |
| `display_settings_changed` | Validates display defaults (`26`) |
| `audio_underrun {browser, device_class, rate, preset}` | Audio health (`preset` is the engine tier) |
| `in_app_browser_banner_viewed`, `capability_probe` | Browser compatibility (`24`); `output_latency_ms` is null (no AudioContext before a gesture) |

**Pseudonymous key:** `analytics_events.user_hash` = HMAC-SHA-256(`ANALYTICS_SALT`, user id), truncated; API and node worker share the salt; `user_hash` is null for visitors; account deletion removes a user's events by hash.

**Practice success metric** (`12` §5): `first_clean_pass_next_session`, the speed of the first clean pass of a later day's first session beside the earlier day's best clean pass. Computed in the web by `nextSessionRetention` (`apps/web/app/features/practice/model/progress-metrics.ts`) from `GET /v1/progress`; no event, the inputs are `practice_sessions` and `practice_attempts` rows.

## 3. Dashboards
13 views in schema `dashboards` (migrations), readable only by role `dashboard_reader`: activation, onboarding funnel, practice quality and input share, trust per model, chords-only fallback, stage/analysis latency, compute per analysis, import funnel, platform health, conversion, display choices. Five Grafana dashboards in `infra/grafana`; `pnpm --filter @splitune/db seed:dashboards` seeds a synthetic week locally. Targets: ≥ 60% reach a slowed loop in session 1; analysis failure rate ≤ 2%; guitar chords-only fallback ≤ 40%, bass ≤ 20%.

## 4. Alert thresholds
No pager. These are what the digest and dashboards are read against: analysis failure rate over 5% in 30 min; p50 full analysis over 120 s; beat grid p50 over 15 s; underrun rate per browser doubling week over week; lifecycle job failures.

## 5. Flags and experiments
- `FLAGS` in contracts carry the defaults; `createFlags()` in the API caches 30 s, a `feature_flags` row wins over the default; `/v1/me` returns every declared flag evaluated. Defaults: `import.url`, `examples`, `v1.speed_trainer`, `v1.midi_wait_mode` and `v1.drums` on (a row set to false is the kill switch); `v1.mic_scoring` and `v1.export` off (not built). Limits also read flags (`14` §2).
- `v1.drums` plans `notes.drums` and opens the drum grid and staff. Success metric: among drums analyses, the share whose recommended view is `drum_grid` (not `chords_only`), with the drums correction and report rate, per `model_id@version`. Pull the flag if drums' report rate exceeds guitar's.
- No experiment framework or fake-door test is built.

## 6. Privacy rules for telemetry
- Pseudonymous ids only; no emails, titles, file names, YouTube ids or audio-derived features in events.
- Analytics must fail closed: the app works when blocked.
- Retention: `analytics_events` 12 months (`LIFECYCLE_ANALYTICS_EVENTS_DAYS`, `prune-retention` in `15` §3); logs per Railway.

## Open questions
- Whether self-assessment (clean pass) correlates with expert ratings: sample in beta.
