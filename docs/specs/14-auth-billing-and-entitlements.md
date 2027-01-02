---
title: Auth, billing and entitlements
---

# Auth, billing and entitlements

Billing complaints are the most frequent pain in the category, so billing hygiene (§4) is a feature, not plumbing. Plans, allowances and their rationale: `23-plans-free-and-paid.md`.

## 1. Auth
Better Auth lives in `apps/api/src/auth.ts`, the only module that imports it, so a switch to a hosted provider stays contained. Pin the version; minor releases have broken things. Its own rate limiter is off in favour of the API's.
- **Sign-in is username and password.** Usernames are 3–30 of `[A-Za-z0-9_.]`, stored lower-case beside the form typed. Passwords are 8–128 characters. Sign-up signs in at once.
- **Placeholder email:** Better Auth needs a unique email, so a before-hook always sets `<username>@users.splitune.invalid`, whatever the request says. It is never deliverable (RFC 6761), and the mailer skips `.invalid`.
- **Google** only when `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are both set; accounts link by verified email.
- **Not built:** magic link, Apple, passkeys, and bearer tokens for a native app. Apple, if ever: the client-secret JWT must be rotated at least every 6 months, the email claim arrives only on first authorisation (store it then), and localhost is not accepted.
- **Recent sign-in:** only account deletion needs it (`04` "Conventions"): the password again, or Google for a Google-only account. It compares the session's creation time.
- **Outgoing email** (billing notices, digest) only when `SMTP_HOST` is set; `EMAIL_FROM` is then required.

## 2. Plans and entitlements
Enforcement only, in `apps/api/src/entitlements.ts` and `admission.ts`; the split, the allowances and the flags are in `23` §2, §6 and §7.
- Ultra has every Plus key; only its limits and queue priority differ. `embed.view` is never gated.
- `mic.scoring`, `offline` and `export` have no feature behind them yet.
- **Admission** covers new analyses, reruns and URL imports. It first settles the user's due billing and loads entitlements on the billing clock; the run's own transaction then counts and reserves (`03` "Usage and billing").
- An idempotent repeat at the cap still returns its run.
- A run that ends `failed`, or with only fallbacks, gives its reservation back.
- **Free reruns:** after a Splitune model upgrade, of a run whose stems were swept, and of a stalled run (`13` §4). Any other rerun uses an allowance, as does the rerun of a failed run, whose own unit was given back.
- **Free's period** is the UTC calendar month, because no user time zone is stored. Plus and Ultra count from their subscription period (`23` §2).
- There are no trials.

## 3. Payment integration (`apps/api/src/billing/`)
- **`BillingProvider`** (`provider.ts`) has one implementation, `MockBillingProvider` (`25` §2). It POSTs every event through the app's own webhook, so entitlements, reminders and cancel flows run the production path.
- **Checkout** answers 409 `already_subscribed` unless the plan's tier is above the current one. Plus can buy Ultra; a new `subscription.activated` replaces the period.
- **Switch** changes the interval inside the tier: the current period stays and the new interval applies at renewal.
- **Downgrade** names a lower paid plan, stored as `next_plan` until the renewal starts it. It is refused when past due.
- **Webhooks:** verify the signature, store the raw event id for idempotency, then apply. Never trust a client redirect for entitlement.
- **`payment.failed`** sets `past_due` and keeps the plan; **`refund.issued`** is only recorded.
- **`settle()`** handles renewals, expiry (when cancelling or past due) and the yearly reminder, each once per period. It runs every 10 min while the app is awake, after each dev-clock move, and for the caller before `GET /v1/me` and admission.
- **Dev clock** (`ENABLE_DEV_CLOCK`): an in-memory offset per API process; only billing logic reads it.
- The client hard-codes no prices: they come from `GET /v1/billing/plans`, which reads `BILLING_CURRENCY` and `BILLING_PRICE_*_MINOR`.
- `GET /v1/billing/history` never shows amounts or card data.

## 4. Billing hygiene rules
`apps/api/test/billing.test.ts` covers rules 3, 4 and 6.
1. No tickets, credits or lifetime plans tied to content.
2. If a trial is ever used: show the charge date at signup and remind 3 days before.
3. Annual renewal reminder by email 7–14 days before, with a direct cancel link. The app sends it 7 days before.
4. Cancel is one tap from Settings, never a retention maze; access continues to the period end.
5. No feature removal for existing subscribers; price changes only for new periods with notice.
6. Failed analyses don't consume the cap.

## 5. Native apps (not built)
App-store rules require IAP for digital subscriptions bought in-app; RevenueCat would map its webhooks into the same `BillingEvent` stream. Keep web checkout the primary path.
