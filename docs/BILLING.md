# ZANG — HS Simple Billing v1.2 / GERCON GmbH

Approved target pricing (AZN):

| Plan | Price | Allowance |
|---|---|---|
| Freelance | 19 AZN/month | Individual |
| Team | 59 AZN/month | Up to 5 people, 35 hours |
| Time top-up | 9 AZN | +5 hours without buying a new subscription |

After verified payment, add 18,000 seconds exactly once, retain usage and recalculate remaining quota atomically. Test duplicate events, failed payments, concurrent operations and quota exhaustion. Confirm expiration and refund rules with GERCON before activation.

Implementation status: legacy Stripe handlers remain; Team quota and top-up are not implemented by this documentation update. Do not advertise them as available until integration and end-to-end tests pass. No secret values in documentation, code or logs. See ../skills/billing-gercon.md.

See the [commercial launch plan](../.agents/plans/001-commercial-launch.md) for the billing acceptance scope.
