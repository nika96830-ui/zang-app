# ZANG — Lemon Squeezy (test mode only)

## Current state and safety

This change is based on `zang-app` branch `feat/stripe-test-checkout-revenue`
(commit `079f943`). That branch was not merged into `main` at inspection time.
It adds a Lemon Squeezy implementation; it does not activate a store or deploy anything.
Do not run setup commands against the published app's database.

A privileged Supabase key was found in `supabase/functions/Supabase-js.`.
The file has been removed from this working copy. The old key remains compromised,
including in Git history: replace it in affected server environments and revoke it
in Supabase before any release. Do not copy it into a test project.

## Launch behavior

- Free: 5 AI-processed meetings per UTC calendar month.
- Freelance: 19 AZN/month, 10 hours of audio per monthly paid period.
- Team remains unavailable. No trials, coupons, annual or usage-based prices at launch.
- Cancellation preserves the current paid allowance until the paid period ends.
- Failed payment, pause, expiration or refund does not grant new paid processing.
- Existing meetings and exports are retained. No automatic transfer of existing
  Stripe subscriptions occurs. Audit any real subscriptions before cutover.

## Required setup (owner action)

1. Confirm/activate a Lemon Squeezy store and its eligibility for your business.
2. Create a fixed monthly Freelance subscription in test mode, quantity one.
3. Set the store/display currency to AZN and a 19 AZN monthly price.
   Official currency documentation confirms AZN display and USD processing at
   the current provider exchange rate. Checkout validates the AZN subtotal and
   reads USD amount/rate from the provider preview. Logs contain price metadata
   only, never credentials, checkout URLs or customer information.
4. Use a separate Supabase development project with synthetic users/data and a
   development app URL. Do not use production Supabase credentials.
5. Install the base schema and existing migrations in order, then
   `20261106193058_lemon_squeezy_subscriptions_and_usage.sql`. Historical Stripe migrations remain
   unchanged; the new migration is additive and keeps legacy data for review.
   Do not replay the base schema against an existing database.
6. Through protected Supabase server secret settings, set:
   - `LEMONSQUEEZY_API_KEY` (test-mode key)
   - `LEMONSQUEEZY_STORE_ID`
   - `LEMONSQUEEZY_VARIANT_FREELANCE`
   - `LEMONSQUEEZY_TEST_MODE=true` (required; live mode is disabled in code)
   - `LEMONSQUEEZY_WEBHOOK_SECRET` (separate random signing secret)
   - `APP_BASE_URL` (development app HTTPS URL)
   - `APP_ALLOWED_ORIGINS` (comma-separated development origins, if needed)
   - `REVENUE_OWNER_USER_ID` (owner's Supabase user UUID, configured server-side)
   Supabase's server URL/anon/service-role variables are also needed.
   No Lemon Squeezy secret belongs in `VITE_*` or browser code.
7. After reviewing the code, deploy `create-checkout`, `lemon-webhook`,
   `customer-portal`, `owner-revenue` and the quota-aware `process-meeting`
   to that isolated test project only. JWT verification is enabled except for
   `lemon-webhook`, which verifies the raw body HMAC-SHA256 signature instead.
8. Configure a test webhook to
   `https://<DEV_PROJECT_REF>.supabase.co/functions/v1/lemon-webhook` for:
   - subscription_created, subscription_updated, subscription_cancelled,
     subscription_resumed, subscription_expired, subscription_paused,
     subscription_unpaused
   - subscription_payment_success, subscription_payment_failed,
     subscription_payment_recovered, subscription_payment_refunded

## Access and synchronization

The browser sends only the plan. The server chooses the store, variant, return URL,
quantity and a short-lived random checkout reference bound to the authenticated user.
Only a signed webhook with that reference can initially link a subscription.
Emails are not used as account ownership proofs.

Webhook processing reads the current subscription and its invoices from Lemon Squeezy.
It accepts only this store, this variant, quantity one and test-mode resources.
Latest paid invoice creation and renewal/expiry dates define the period; unexpected
periods fail closed. This assumes fixed monthly subscriptions without prorations.
A refund of the most recent invoice stops paid processing pending resolution.
Late and duplicate events cannot reset a newer provider state: profile update,
checkout binding and event recording are atomic in the database.
A webhook arriving before its invoice is available grants no paid allowance;
subsequent subscription-payment events synchronize the completed payment.
If an event exhausts provider retries, investigate it and replay from the provider
rather than manually setting `profiles.plan` from the browser.

Subscription management fetches a fresh signed customer portal URL server-side.
Revenue is owner-only and includes only test subscriptions for this store/variant.
Historical MRR is an estimate from current invoice prices, not an accounting report.
Refunds are attributed to the original invoice month; fees/payouts are not modeled.
Daily background refresh remains out of scope.

## Verification before any release

Local tests mock external services. They do not prove the external store is configured.
In the isolated project, check actual test checkout, valid/invalid signatures,
repeated and out-of-order events, renewal, failed/recovered payment, cancellation,
refund, expiry, account isolation, attempts to modify billing fields and owner-only
revenue. Check 5-meeting and 36,000-second limits and saved-data access.

Never infer success from a redirect: the profile must show confirmed paid access.
Refresh Settings after waiting for a test webhook to see its updated state.
Do not enable live mode or deploy to production without separate owner approval.
Before eventual cutover, inventory existing Stripe customers, then plan cancellation
or migration with the owner. Removing source code does not disable deployed Stripe
functions/webhooks: retire those and old Stripe secrets only after that review.

## API references

- https://docs.lemonsqueezy.com/api/checkouts/create-checkout
- https://docs.lemonsqueezy.com/guides/developer-guide/webhooks
- https://docs.lemonsqueezy.com/api/subscriptions/the-subscription-object
- Official SDK source used to verify API fields when docs returned HTTP 403:
  https://github.com/lmsqueezy/lemonsqueezy.js/tree/main/src

## Inspected production-shaped upgrade

The current Zang metadata contains `profiles` (8 columns, including `plan`) and
`usage`, but no Lemon subscription fields or audio-second usage table. The new
Lemon migration now includes the missing provider-neutral billing fields and
quota function; it can upgrade that shape without replaying the old Stripe
migration. Existing legacy Free-month usage is included in the count without
inventing audio durations. Both paths are exercised locally. Nothing has been
applied to the hosted project.

The localhost handler simulation runs via `npm test` in
`tests/lemon-webhook-flow.test.mjs`. It uses the real webhook handler and SQL,
a local database engine, and a provider double. It is not a provider Sandbox test.
A public tunnel has not been opened: there is no configured merchant/webhook yet.
For an eventual real Sandbox run, prefer a separate Supabase development project's
hosted webhook URL; no localhost tunnel is needed for that setup.
