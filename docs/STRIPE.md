# ZANG — migration to GERCON/Stripe

HS Simple Billing Central v1.2 is the selected route; the previous direct Stripe checkout is not the new integration. The candidate checkout is hard-disabled until all acceptance gates pass; existing legacy payment handlers and records remain unchanged pending reconciliation. Do not sell new plans using legacy price IDs or substitute another provider. No LIVE activation is established by this change.

Do not delete historical payment data or rotate existing secrets as part of this candidate. The dedicated GERCON app key must be entered only into protected backend secrets after secure handoff. Confirm actual authenticated API, signed callbacks and historical subscription migration, and coordinate final release with GERCON.

See [current billing requirements](BILLING.md) and [commercial launch plan](../.agents/plans/001-commercial-launch.md).
