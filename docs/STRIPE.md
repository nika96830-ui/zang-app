# ZANG — Billing migration from Stripe

Legacy Stripe code remains in the repository. Do not use legacy price IDs to sell the new plans. See [current billing requirements](BILLING.md). No payment provider has been activated by this documentation change.

Keep existing environment secrets unchanged. Verify the GERCON contract and migration plan before replacing checkout or webhook handlers.

See the [commercial launch plan](../.agents/plans/001-commercial-launch.md) for legacy subscription reconciliation and rollout boundaries.
