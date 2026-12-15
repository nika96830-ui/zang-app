# ZANG — HS Simple Billing v1.2 / GERCON GmbH

Approved target pricing (AZN):

| Plan | Price | Allowance |
|---|---|---|
| Freelance | 19 AZN/month | Individual |
| Team | 59 AZN/month | Up to 5 people, 35 hours |
| Time top-up | 9 AZN | +5 hours without buying a new subscription |

After verified payment, add 18,000 seconds exactly once, retain usage and recalculate remaining quota atomically. Test duplicate events, failed payments, concurrent operations and quota exhaustion. Confirm expiration and refund rules with GERCON before activation.

Implementation status (updated with the `fix/cors-and-team-quota` branch):
- `usage-quota.js` now enforces the Team plan's 35 hours/month and the +5 hour (18,000s) time
  top-up, combined on top of a plan's base hours and spent in order (base hours first, then the
  top-up) via `computeBonusConsumption`. Covered by `tests/usage-quota.test.mjs`.
- `supabase/migrations/20261212000000_team_plan_and_topups.sql` adds the server-only
  `bonus_seconds_balance` column, an idempotent `apply_time_topup` RPC (safe to call twice for
  the same provider event id) and `consume_bonus_seconds`. **Not yet run against any Supabase
  project** — review it and run on an isolated test project first, same as the existing
  migrations.
- No GERCON/HS Simple Billing v1.2 adapter exists yet: `supabase/functions/billing-webhook/`
  stays an inert skeleton (`parseProviderPayload` throws `NOT_CONFIGURED`, so it always returns
  501) because GERCON's real payload shape, header name and event names are not confirmed. It is
  wired to route a `topup` event to `apply_time_topup` once that adapter is written, but nothing
  calls it today — **do not consider GERCON activated**.
- Team usage is tracked per owning profile, not pooled across the plan's up to 5 seats — there is
  no shared team/account id in the schema yet. Multi-seat pooling is a separate, not-yet-scoped
  task.
- Legacy Stripe handlers remain in the repository for reference and for reconciling customers who
  already subscribed through Stripe, but `create-checkout` now refuses to create any new session
  (returns `410 DEPRECATED_BILLING_PROVIDER`) so no one can be charged the stale Stripe prices —
  see docs/STRIPE.md.
- Do not advertise Team or the time top-up as purchasable in the product until a real GERCON
  integration and end-to-end tests exist. No secret values in documentation, code or logs. See
  ../skills/billing-gercon.md.

See the [commercial launch plan](../.agents/plans/001-commercial-launch.md) for the billing acceptance scope.
