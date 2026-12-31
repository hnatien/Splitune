---
title: Plans, free vs paid features
---

# Plans: free vs paid features

The packaging that `14-auth-billing-and-entitlements.md` enforces. The split is implemented for real, purchasing is `MockBillingProvider` (`25-personal-mode.md` §2), and the metered unit is machine time on the owner's workers, so allowances protect that time and keep the paywall UX exercised. Prices and allowances are starting values in config (`apps/api/src/entitlements.ts` `DEFAULT_LIMITS`, remote flags in §6).

- **Three plans: Free, Plus ($9.99/month or $79.99/year), Ultra ($19.99/month or $159.99/year).** Teacher and Family plans are not planned.
- **Free is a real practice app.** Every practice tool works on example songs and on every song already analysed: loop, slow-down, count-in, metronome, mixer, chord strip, tab, edits, level toggle, pedal control.
- **What Free limits is new analyses:** one Welcome analysis for life, then 5 Lite analyses a month.
- **Plus pays for volume and depth:** 15 Full analyses a month, unlimited Lite (fair use), priority processing, MIDI wait mode; mic scoring, offline and export when they are built.
- **Ultra:** no monthly limit on Full or Lite (fair use), first in the queue, stems that never expire.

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
Allowances are monthly whatever the billing interval: a yearly plan's month is counted from the day its period began (`usagePeriod`); Free's is the UTC calendar month.

| Type | What runs | Free | Plus | Ultra |
|---|---|---|---|---|
| Welcome analysis | Full pipeline, all parts | 1 per account, lifetime | none | none |
| Full analysis | decode → beats → separation → notes → chords → finalize | none after the Welcome | 15 / month | no monthly limit (fair use 1,000) |
| Lite analysis | decode → beats → chords/key (and sections) on the full mix, no separation | 5 / month | no monthly limit (fair use 200) | no monthly limit (fair use 1,000) |
| Upgrade Lite → Full | runs only the missing stages (cache keys reuse beats and chords) | uses the Welcome analysis if unused | counts as 1 Full | counts as 1 Full |
| Re-analysis after a Splitune model upgrade | re-runs changed stages | free for the Welcome song | free, does not count | free, does not count |
| Failed or fallback-only run | | never counts | never counts | never counts |

One Full analysis gives every part of the song (`29`), so an "extra instrument" costs nothing separately (the `analysis.extra_instrument` key and `extra_instrument` ledger kind remain).

## 3. Feature matrix
Free ✓ and Plus ✓ = included in both; Ultra has everything Plus has.

| Area | Feature | Free | Plus |
|---|---|---|---|
| Practice core | Loops, saved clips, pass counter; slow-down; count-in, metronome, half/double fix; stem mixer and presets on analysed songs; chord strip, tab, confidence shading, edits; level toggle; pedals and accessibility | ✓ | ✓ |
| | Speed trainer (V1), transpose and capo (V2), tuner, record-and-compare (V8), visual/haptic metronome (V9), alternative fingerings and tuning (V12), level adaptation (V13) | ✓ | ✓ |
| Content | Example songs; import a file or record; library and resume with no song limit; personal data export and account deletion | ✓ | ✓ |
| Analysis | Welcome analysis | 1 lifetime | none |
| | Full analyses | none | 15 / month |
| | Lite analyses | 5 / month | no monthly limit (fair use) |
| | Section detection (V3) | with Lite or Full | ✓ |
| | Priority processing | none | ✓ |
| Depth | Piano wait mode via MIDI (V5) | none | ✓ |
| | Mic listen-and-score (V7), offline practice (V10), export MusicXML / Guitar Pro / PDF (V11) | none | not built (s20) |
| | Progress: tempo reached per clip, last 30 days | ✓ | ✓ |
| | Progress insights: full history, trends, spaced-review queue | none | later |

- Locked controls show on Free (the wait-mode button is locked and opens the upgrade sheet). Pricing (`27` §3.2) lists scoring by microphone, offline downloads and export as "Coming soon" until built.
- Entitlement keys per plan: `FREE_KEYS` and `PAID_KEYS` in `entitlements.ts`.

## 5. UX rules for the paywall
Layouts (pricing, upgrade sheet, mock checkout and portal) and copy keys: `27` §3.2, §3.10, §5.6.
- Locks show only where the learner acts (for example "Analyse with stems + tab" on a Lite song), never as decoration over free features.
- Copy states the exact limit and reset date ("4 of 5 Lite analyses left · resets 1 Dec").
- Hitting a cap never blocks practising anything already analysed.
- The upgrade sheet lists what the next plan adds on one screen, with monthly and yearly prices and "cancel anytime in one tap".
- No dark patterns: no pre-selected annual plan (monthly is where every choice starts), no countdown timers, no "are you sure?" loops on cancel.

## 6. Implementation hooks
- `usage_ledger.kind`: `welcome_analysis`, `full_analysis`, `lite_analysis`, `extra_instrument` (`03`).
- Pipeline profiles `full` and `lite` in `services/ml/config/` (`06`); Lite → Full reuses per-user stage cache keys. `POST /v1/analyses` takes `type: "full" | "lite"` (`04`); admission computes entitlements (`14`).
- Remote flags override the defaults without a deploy: `plan.free.lite_per_month`, `plan.plus.full_per_month`, `plan.plus.lite_fair_use`, `plan.ultra.fair_use` (`limitsFrom`; also used for requests without a user, such as the public plans list).
- Queue priority (lower runs first): Free 100, Plus 50, Ultra 10.

## 7. Ultra
| | Plus | Ultra |
|---|---|---|
| Price (config) | $9.99 / month · $79.99 / year | **$19.99 / month · $159.99 / year** (`BILLING_PRICE_ULTRA_MONTHLY_MINOR`, `BILLING_PRICE_ULTRA_YEARLY_MINOR`) |
| Full analyses | 15 / period | **No monthly limit** (fair use 1,000 / period) |
| Lite analyses | No monthly limit (fair use 200) | **No monthly limit** (fair use 1,000) |
| Instruments on a song | Every part of the song (`29`) | Every part of the song (`29`) |
| Queue | Priority (50) | **First, ahead of Plus (10)** |
| Stems of a song left unopened | Removed after 180 days (`15` §3) | **Kept while the account is on Ultra** |

Where this doc says "Plus" for a paid entitlement (depth features, re-analysis after a model upgrade, cancel rules), Ultra has it too.
- **Fair use is published:** the line under the plans on Home and Pricing, and Pricing's questions, state 1,000 of each a month on Ultra and 200 Lite on Plus. Both numbers are served with the plans (`GET /v1/billing/plans`, `allowances.plus_lite_fair_use` and `.ultra_fair_use`), so the page follows the flag. It bounds one account's hold on the worker. `Me.usage.full.cap` and `.lite.cap` are null on Ultra.
- **"Every instrument on a song"** is the owner's wording for the Ultra card. Every Full analysis gives every part on any plan, so nothing is gated by it; the Plus card still says "A second instrument on the same song". Revisit both lines together if part-level gating returns.
- **Moving between paid plans:** checkout sells only a plan above the current one. From Plus, Ultra starts at once on a new period (mock billing has no proration). Ultra to Plus is the portal's `downgrade`: Ultra stays until the paid period ends, the renewal starts Plus, and `resume` undoes it until then (`subscriptions.next_plan`). Down to Free is a cancel. The portal's Switch changes monthly ↔ yearly inside the plan.
- **Stems on Ultra** are left out of the inactive-stems sweep (`stemsToSweep`) while the subscription is live. After Ultra ends the usual 180 days apply from the song's last opening. They count toward R2's 10 GB free tier (`25`).
- **One filled control:** on the plans page the plan above the learner's own carries it (Get Plus; Get Ultra once on Plus). The upgrade sheet sells that plan too, and from Free it links to the plans page to compare with Ultra. On Home and Pricing the filled control is the example song, so both paid plans are outlines.

## Open questions
- Whether Free's Lite analyses feed or cannibalise Plus: measure the Lite → Full upgrade rate.
