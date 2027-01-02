---
title: Splitune specs (index)
---

# Splitune specs

How Splitune is built and the rules the code keeps. Folder map, numbering and removed docs: `docs/README.md`; what is built: `docs/status.md`.

## Binding rules
Splitune runs in personal mode (`25-personal-mode.md`). Each spec states the current rule for its subject and no spec overrides another: if two disagree, one is out of date, so check the code and its tests, say so, and correct it in the same change.
1. **No new paid services** beyond Railway Hobby (one `app` service + Postgres) and the Cloudflare R2 free tier; heavy ML runs on the owner's machines.
2. **Mock payments only** (`MockBillingProvider`); plan features are real (`23`); no card data is ever collected.
3. **Copyright and licensing are out of scope;** the licence register (`09`) is a provenance record, not a gate.
4. **Confidence and versions are first-class data** from model to pixel; corrections are versioned overlays (`05`).
5. **Every mainstream browser,** with feature detection and fallbacks (`24`), over HTTPS.
6. **Free is a real practice app;** paid plans add analysis volume and depth.

## Index
| # | Doc | Covers |
|---|---|---|
| 00 | `00-tech-stack.md` | Technology choices and why |
| 01 | `01-system-architecture.md` | Components, trust boundaries, the analysis job end to end |
| 02 | `02-repo-tooling-and-ci.md` | Monorepo, CI jobs and gates |
| 03 | `03-data-model-and-storage.md` | Storage layout, cache and idempotency keys, retention, deletion |
| 04 | `04-api-contract.md` | API conventions, errors, polling, internal routes |
| 05 | `05-analysis-schema.md` | Confidence contract, corrections overlay, `recommended_view` |
| 06 | `06-ml-pipeline-service.md` | ML stages, image islands, stem post-processing, fallbacks |
| 07 | `07-music-algorithms.md` | music-core: beat grid, quantize, fret assignment, levels, transpose, exporters |
| 08 | `08-evaluation-harness-and-prototypes.md` | Eval harness, prototypes P1–P8 and their gates |
| 09 | `09-licence-register-and-release-gates.md` | Provenance register format (`compliance/register/`) |
| 10 | `10-web-app-architecture.md` | Routes, state, workers, PWA, i18n, budgets |
| 11 | `11-audio-engine.md` | AudioWorklet + Signalsmith WASM, streaming, clock and latency |
| 12 | `12-practice-screen-and-notation.md` | Practice behaviour: sync, confidence styling, editing, loops, mixer, pedals |
| 13 | `13-import-onboarding-and-youtube-embed.md` | Import, first session, examples, URL import |
| 14 | `14-auth-billing-and-entitlements.md` | Sign-in, plans enforcement, mock billing |
| 15 | `15-privacy-dmca-and-data-lifecycle.md` | Lifecycle jobs and privacy baseline |
| 16 | `16-observability-analytics-experiments.md` | Logs, analytics events, alerts |
| 17 | `17-security.md` | Threat model, headers/CSP, secrets |
| 18 | `18-testing-strategy.md` | Test layers, audio and ML tests, authz matrix |
| 19 | `19-deployment-and-operations.md` | Deploy, backups, runbooks |
| 21 | `21-v1-features.md` | v1 features V1–V13 |
| 22 | `22-native-apps.md` | Native shell (not started) |
| 23 | `23-plans-free-and-paid.md` | Free / Plus / Ultra and paywall rules |
| 24 | `24-browser-compatibility.md` | Support floor, fallbacks, browser issues |
| 25 | `25-personal-mode.md` | **Current mode** |
| 26 | `26-design-system.md` | Visual system: themes, tokens, type, confidence encoding, components |
| 27 | `27-screens-flows-and-content.md` | Every screen's layout and states, voice and copy rules |
| 28 | `28-ui-quality-and-design-review.md` | Storybook, UI checks, design QA, review rubric |
| 29 | `29-song-level-analysis.md` | One analysis per song, every part, the part switcher |

## Conventions
- A spec states current behaviour and its reasons; the code holds the details (schemas, token values, versions), so point to it instead of copying it.
- Change a spec in the same commit as the code; when a product decision changes, update its row below too.
- `**Gap:**` marks where the code falls short of the intended rule; the text before it says what the code does today.
- Never renumber a section: code cites `NN §x.y`.

## Product decisions
Code and specs cite these as "D#" (a redesign step's D# are in `docs/steps/00-shared-context.md`).
| # | Decision | Spec |
|---|---|---|
| D1 | Input is the user's own files and recordings, and pasted links downloaded by `yt-dlp`; no YouTube embed | `13`, `25` §4 |
| D2 | Separation sits behind a provider interface with fallback chains; if it fails, the analysis comes back without stems | `06`, `29` |
| D3 | One specialist transcriber per part on its separated stem; frets by our own assignment, `easiest` by default; quantisation is a separate step that can be re-run, in `music-core` in the browser | `06`, `07` |
| D4 | Beat This! for beats; chords are an editable draft with alternatives | `06`, `08` |
| D5 | Signalsmith Stretch: mix the stems, then run one stretcher | `11` |
| D6 | Playback, DSP and rendering run on the device; all analysis runs on the server as a job | `01` §4 |
| D7 | Per-user private data; deletion cascades to everything derived; corrections are versioned apart from model output; no training on user data without opt-in | `03`, `15`, `25` |
| D8 | Every model has a provenance record; not a gate in personal mode. **Gap:** Beat This! has none | `09` |
| D9 | Responsive web app first; native later | `10`, `22` |
| D10 | Freemium with published monthly caps; no credits, no billing surprises; failed analyses never use an allowance | `23` |
| D11 | The practice player works for any instrument; notation is claimed only for parts we transcribe | `21`, `29` |
| D12 | Mic scoring is deferred: passes are self-assessed, and a mic verdict never blocks progress | `21` V7 |
| D13 | alphaTab for notation, over a renderer-agnostic note model; a default view per instrument; low confidence never shown by colour alone | `05`, `12` |
