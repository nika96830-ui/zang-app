# ZANG — Billing migration from Stripe

Legacy Stripe code remains in the repository. Do not use legacy price IDs to sell the new plans. See [current billing requirements](BILLING.md). No payment provider has been activated by this documentation change.

As of `fix/cors-and-team-quota`: `create-checkout` is hard-blocked (returns `410
DEPRECATED_BILLING_PROVIDER` for every request, before touching Stripe) so it can no longer create
a new subscription at the stale Freelance/Team prices wired into it. `stripe-webhook` is left
functional, unchanged, so any customer who already has a live Stripe subscription from before the
GERCON migration keeps getting correct renewal/cancellation updates instead of silently drifting
out of sync with Stripe — it is not a reference for new billing code.

Keep existing environment secrets unchanged. Verify the GERCON contract and migration plan before replacing checkout or webhook handlers.

See the [commercial launch plan](../.agents/plans/001-commercial-launch.md) for legacy subscription reconciliation and rollout boundaries.
