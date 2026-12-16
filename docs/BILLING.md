# ZANG — HS Simple Billing Central v1.2 / GERCON GmbH

Commercial catalogue agreed in the 16 December 2026 handoff, EUR prices including VAT:

| Offer | Price | Central offer ID |
|---|---:|---|
| Starter | Free | No checkout |
| Freelance monthly | €10/month | zang-freelance-monthly |
| Freelance annual | €95/year | zang-freelance-annual |
| Team monthly | €32/month | zang-team-monthly |
| Team annual | €320/year | zang-team-annual |
| Additional 5 hours | €5 one-time | zang-addon-5h |

Existing users, usage and subscriptions must not be reset. Existing target limits (Freelance 10 hours, Team 35 hours/up to five members) are not changed by price updates; confirm monthly quota/annual billing allocation, add-on validity, refund and grace-period rules before activating them. An add-on grants 18,000 seconds once per verified transaction with consumption retained. Verify duplicate events, failed payments, concurrent operations and quota exhaustion.

## Candidate status

- Existing ZANG project; no new Stripe account, sandbox or project. No production deployment or payment activation.
- The new server-only checkout adapter validates the chosen offer against the central catalogue, derives the customer from Supabase Auth, binds idempotency to customer/offer/attempt and fixes the return path to /billing/return. HTTPS transport uses the app credential only in the server Authorization header.
- The new checkout route remains hard-disabled until the authorized contract and legal/technical release checks are verified. Existing Stripe webhook history is retained for reconciliation; no new checkout via old provider and no fallback.
- Central entitlement response is not a verified source of individual add-on transactions. Do not update entitlements, subscription periods or the quota ledger until the exact signed callback/polling contract, transaction identity and refund rules are confirmed.
- No secret values in documentation, frontend, repository or logs. Only the dedicated app key in protected ZANG Supabase Edge Function secrets; no GERCON master credentials.

## Outstanding acceptance

1. Agree a secure key transfer directly into backend secrets and a non-payment authorized API smoke test; use the existing approved isolated test environment if available. No new sandbox by default. Never use test cards against LIVE.
2. Confirm actual wire response shape and authenticated offer IDs, checkout session fields, central-to-ZANG signed callback scheme, invoice/subscription states and stable unique identities for each add-on/refund.
3. Reconcile historical subscriptions and provider records without deletion; implement server-side atomic event and usage updates after the contract is verified. Test duplicate and out-of-order events, two parallel add-ons, refunds, renewals, cancellations and failed/async payment.
4. Review and sign commercial/merchant, tax, consumer, privacy and support terms. Candidate legal notice is a transition statement, not signed or legally approved terms.
5. Verify exact release SHA, existing open PR compatibility, test environment, iPhone and rollback before production. GERCON owner workflow and separate ZANG owner authorization required for LIVE.

See [billing engineering guidance](../skills/billing-gercon.md), [commercial launch plan](../.agents/plans/001-commercial-launch.md) and [Stripe migration](STRIPE.md).
