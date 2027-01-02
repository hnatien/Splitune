---
title: Plans, free vs paid features
---

# Plans: free vs paid features

The packaging that `14-auth-billing-and-entitlements.md` enforces. The split is real; purchasing is mocked (`25-personal-mode.md` §2). The metered unit is machine time on the owner's workers, so allowances protect that time and keep the paywall exercised. Prices and allowances are starting values in config (§6).

- **Three plans: Free, Plus ($9.99/month or $79.99/year), Ultra ($19.99/month or $159.99/year).** Teacher and Family plans are not planned.
- **Free is a real practice app:** every practice tool works on example songs and on every song already analysed. What Free limits is new analyses.
- **Plus** pays for volume and depth. **Ultra** removes the monthly limits, goes first in the queue and keeps inactive stems.

## 1. Rules
| # | Rule |
|---|---|
| F1 | Don't paywall the basics or the aha: slow-down, loop, transpose, the first isolated part stay free. |
| F2 | Meter what costs machine time per use (separation, GPU stages). |
| F3 | Tools that run on the device stay free. |
| F4 | Charge for depth that committed learners value: mic scoring, MIDI wait mode, offline, export, insights. |
| F5 | Caps are published and predictable; a failed or fallback-only run never counts. |
| F6 | No take-backs: a feature given to Free or to existing subscribers never moves up a plan. |
| F7 | Watching an embed is never behind a paywall. |
| F8 | No card-required trial: the Welcome analysis is the trial. |

## 2. Analysis types (the metered unit)
Allowances are monthly whatever the billing interval: a yearly plan's month is counted from the day its period began; Free's is the UTC calendar month.

| Type | What runs | Free | Plus | Ultra |
|---|---|---|---|---|
| Welcome analysis | Full pipeline, all parts | 1 per account, lifetime | none | none |
| Full analysis | Separation, notes and chords for every part | none after the Welcome | 15 / month | no monthly limit (fair use 1,000) |
| Lite analysis | Beats and chords/key on the full mix, no separation | 5 / month | no monthly limit (fair use 200) | no monthly limit (fair use 1,000) |
| Upgrade Lite → Full | Reuses decode and beats; chords run again on the stems | uses the Welcome analysis if unused | counts as 1 Full | counts as 1 Full |

- **Never counted, on any plan:** a failed or fallback-only run, and the free reruns of `14` §2.
- **No charge for an extra instrument:** one Full analysis gives every part (`29`). The `analysis.extra_instrument` key and the `extra_instrument` ledger kind remain only for old rows.

## 3. Feature matrix
Ultra has everything Plus has.

| Feature | Free | Plus |
|---|---|---|
| Every built practice tool, including speed trainer (V1), capo (V2), fingerings and tuning (V12), level adaptation (V13) | ✓ | ✓ |
| Transpose (V2), tuner, record-and-compare (V8), visual/haptic metronome (V9) | free when built | free when built |
| Example songs, import, recording, a library with no song limit, data export, account deletion | ✓ | ✓ |
| Section detection (V3), with Lite or Full; no screen shows sections yet (s41b) | ✓ | ✓ |
| Progress: tempo reached per clip, last 30 days | ✓ | ✓ |
| Priority processing | none | ✓ |
| Piano wait mode via MIDI (V5) | none | ✓ |
| Mic listen-and-score (V7), offline practice (V10), export MusicXML / Guitar Pro / PDF (V11) | none | not built (s20); "Coming soon" on Pricing |
| Progress insights: full history, trends, spaced-review queue | none | later |

## 5. UX rules for the paywall
Layouts and copy: `27` §3.2, §3.10, §5.6.
- Locks show only where the learner acts (for example the wait-mode button, or "Analyse with stems + tab" on a Lite song), never as decoration over free features.
- Copy states the exact limit and reset date ("4 of 5 Lite analyses left · resets 1 Dec").
- Hitting a cap never blocks practising anything already analysed.
- The upgrade sheet says what the next plan adds on one screen, with monthly and yearly prices and "cancel anytime in one tap".
- No dark patterns: no pre-selected annual plan (monthly is where every choice starts), no countdown timers, no "are you sure?" loops on cancel.

## 6. Implementation hooks
- **Flags** override the allowances without a deploy, when enabled with a non-negative integer: `plan.free.lite_per_month`, `plan.plus.full_per_month`, `plan.plus.lite_fair_use`, `plan.ultra.fair_use`. They also apply to requests without a user, such as the public plans list.
- **Queue priority** (lower runs first): Free 100, Plus 50, Ultra 10.

## 7. Ultra
Where this doc says "Plus" for a paid entitlement (depth features, cancel rules), Ultra has it too.
- **Stems on Ultra** are left out of the inactive-stems sweep while the subscription is live. After it ends the usual 180 days apply from the song's last opening. They count toward R2's 10 GB free tier (`25`). The 14-day sweep of replaced stems (`15` §3) has no exemption.
- **Fair use is published** wherever "no monthly limit" is said on Home and Pricing. Both numbers come with `GET /v1/billing/plans`, so the page follows the flag. Fair use bounds one account's hold on the worker.
- **"Every instrument on a song"** is the owner's wording for the Ultra card. Every Full analysis gives every part on any plan, so nothing is gated by it; the Plus card still says "A second instrument on the same song". Revisit both lines together if part-level gating returns.
- **Moving up:** checkout sells only a plan above the current one. From Plus, Ultra starts at once on a new period (mock billing has no proration).
- **Moving down:** Ultra stays until the paid period ends, the renewal starts Plus, and `resume` undoes it until then. Down to Free is a cancel.
- **One filled control:** on the plans page the plan above the learner's own carries it, and the upgrade sheet sells that plan too. On Home and Pricing the filled control is the example song, so both paid plans are outlines.

## Open questions
- Whether Free's Lite analyses feed or cannibalise Plus: measure the Lite → Full upgrade rate.
