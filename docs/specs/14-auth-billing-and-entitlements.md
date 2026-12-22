---
title: Auth, billing and entitlements
---

# Auth, billing and entitlements

Billing complaints are the most frequent pain in the category, so billing hygiene (§4) is a feature, not plumbing. Plans and their rationale: `23-plans-free-and-paid.md`. Payments are mocked (`25-personal-mode.md` §2).

## 1. Auth
Better Auth in `apps/api/src/auth.ts`, the only module that imports it (a switch to a hosted provider stays contained). Pin the version; minor releases have broken things. Drizzle adapter on the app database; models map to `users`/`auth_sessions`/`auth_accounts`/`auth_verifications`; telemetry off; Better Auth's limiter off in favour of the API's Postgres limiter.
- **Sign-in is username and password:** `username` plugin (3–30 of `[A-Za-z0-9_.]`, lower-case in `users.username`, as typed in `users.display_username`); `emailAndPassword` 8–128 characters; sign-up signs in at once. Better Auth needs a unique email, so a before-hook on `/sign-up/email` always sets `<username>@users.splitune.invalid` (never deliverable, RFC 6761; the mailer skips `.invalid`), whatever the request says.
- Google only when `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are both set; accounts link by verified email.
- Magic link, Apple and passkeys are not built. Apple (if ever): the client-secret JWT must be rotated at least every 6 months, the email claim arrives only on first authorisation (store it then), localhost is not accepted.
- Sessions: HttpOnly secure cookies on web, 30 days rolling; bearer tokens for native.
- `requireRecentAuth(session, { maxAgeS = 600 })` compares the session's creation time. Account deletion and email change need it: the password again (Google for a Google-only account).
- Pre-signup onboarding progress is stored locally and merged on first sign-in.
- Outgoing email (billing notices, digest) only when `SMTP_HOST` is set (`EMAIL_FROM` then required).

## 2. Plans and entitlements
Enforcement only; the split is in `23`. Ultra (`23` §7) has every Plus key, `analysis.full` and `analysis.lite` at no monthly limit (fair use 1,000 each), queue priority 10.

| Entitlement key | Free | Plus |
|---|---|---|
| `practice.core` (loop, slow-down, count-in, metronome, mixer, chords, tab, edits, level, pedals) | ✓ | ✓ |
| `analysis.welcome` | 1 lifetime | — |
| `analysis.full` | — | 15 / period |
| `analysis.lite` | 5 / period | unlimited (fair use 200) |
| `analysis.extra_instrument` | — | counts as 1 full |
| `processing.priority` | — | ✓ |
| `midi.wait_mode`; `mic.scoring`, `offline`, `export` (features not built) | — | ✓ |
| `embed.view` | ✓ always, never gated (`15` §1) | ✓ |

- `entitlements({subscription, ledger, limits}, now)` in `apps/api/src/entitlements.ts` is a pure function; `GET /v1/me` returns it. `admit(ent, type, limits, {charged})` returns kind (welcome/full/lite), priority (`PRIORITY = { free: 100, plus: 50, ultra: 10 }`), `UsageCharge` and the 402 details.
- Limits are constants overridden by flags `plan.free.lite_per_month`, `plan.plus.full_per_month`, `plan.plus.lite_fair_use`, `plan.ultra.fair_use` (enabled + non-negative integer value), so caps change without a deploy.
- **Admission** in `POST /v1/analyses {type}` (`admission.ts`): inside the run's transaction, count `usage_ledger` rows of that kind for the period and insert a reservation; `AllowanceExhaustedError` becomes 402. An idempotent repeat at the cap still returns its run. A run that ends `failed` (or only fallbacks) reverses its reservation. User re-runs count; re-runs after a Splitune model upgrade don't. Admission first settles the user's due billing and loads entitlements on the billing clock.
- Period: Plus = subscription period; Free = UTC calendar month (no user time zone yet). On a yearly plan the period is each month of the subscription year, counted from the day it began (`23` §2). The remaining allowance and reset date show in the library header.
- Not built: classifying a second instrument on the same song as `extra_instrument` (Plus requests are always `full_analysis`; both count against the same cap); trials.

## 3. Payment integration (`apps/api/src/billing/`)
`provider.ts` holds the `BillingProvider` interface (`createCheckout`, `createPortal`, `verifyWebhook`) and `addInterval` (month-end clamping). The wire form of the normalised `BillingEvent` is in `packages/contracts/src/api/billing.ts` (snake_case fields, refunds as `amount_minor`).
- `MockBillingProvider` (`mock.ts`) is the only implementation (`BILLING_PROVIDER=mock`, `25` §2): a signed checkout page (confirm or cancel), and a portal that is Settings → Billing itself (`createPortal` returns `/settings/billing`; actions cancel, resume, switch, downgrade); no card inputs and no simulate controls. Every mock event is POSTed through the app's own `/internal/billing/webhook`, so entitlements, reminders and cancel flows run the production path. Checkout success emits `subscription.activated` with a per-session event id; portal switch keeps the current period, the new interval applies at renewal. `payment_failed` (sets `past_due`, keeps the plan) and `refund` (recorded only) are handled by the webhook but no mock action emits them: tests post them signed.
- Webhooks: verify the signature, store the raw event id for idempotency, upsert `subscriptions`, emit analytics, never trust client redirects for entitlement.
- `service.ts` runs webhook side effects (analytics `checkout_completed`, `subscription_cancelled`; cancellation and payment-failed emails). `settle()` handles renewals, expiry (when cancelling or past due) and the yearly reminder 7 days ahead, once per period, with period-based event ids. It runs every 10 min while the app is awake (not under `NODE_ENV=test`), after each dev-clock move, and for the caller before `GET /v1/me` and admission.
- Dev clock (`ENABLE_DEV_CLOCK`): in-memory offset per API process; only billing logic reads it.
- Plan ids: `paid_monthly`/`paid_yearly` (Plus), `ultra_monthly`/`ultra_yearly`; `tierOf`, `intervalOf`, `planFor`, `tierRank` in `packages/contracts/src/api/plan.ts`. `GET /v1/billing/plans` lists the four plans with a `tier`; the client hard-codes no prices. `POST /v1/billing/checkout` answers 409 `already_subscribed` unless the plan's tier is above the current one (Plus can buy Ultra; a new `subscription.activated` replaces the period). The portal switch stays inside the tier; `downgrade` names a lower paid plan, stored as `next_plan` until the renewal starts it (409 when past due). `GET /v1/billing/history` lists the caller's own `billing_events` (newest first, at most 24) as kinds (started, renewed, switched, downgraded, cancelled, resumed, payment_failed, refunded, ended) with a date and plan, never amounts or card data.
- Config: `BILLING_PROVIDER`, `BILLING_WEBHOOK_SECRET` (required, ≥ 16 chars), `BILLING_CURRENCY`, `BILLING_PRICE_{MONTHLY,YEARLY,ULTRA_MONTHLY,ULTRA_YEARLY}_MINOR`.

## 4. Billing hygiene rules (each has a test)
1. No tickets, credits or lifetime plans tied to content.
2. If a trial is ever used: show the charge date at signup and remind 3 days before.
3. Annual renewal reminder 7–14 days before (email), with a direct cancel link.
4. Cancel is one tap from Settings, never a retention maze; access continues to the period end.
5. No feature removal for existing subscribers; price changes only for new periods with notice.
6. Failed analyses don't consume the cap.

## 5. Native apps (not built)
App-store rules require IAP for digital subscriptions bought in-app; RevenueCat would map its webhooks into the same `BillingEvent` stream. Keep web checkout the primary path.

## Open questions
- Free-tier allowance after the first song (0 vs 1–3 a month).
