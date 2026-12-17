# ZANG signed HS Central receiver candidate — 18 December 2026

Scope: existing ZANG repository, Draft PR #19; no merchant code from GERCON is copied into this repository. Original handoff: `ZANG-Billing-Central-Source-undyeni-Webhook-Kandidat.zip`. Six supplied SHA-256 sums matched; original Central source SHA-1 `62c64e7802e28437cb9d38bd9f2b05fbf33c4a24` matched the handoff. All 28 supplied Node tests reproduced locally. This does not independently prove Central's deployed revision or tax/legal approval.

## Receiver contract

- Configured endpoint names (only usable after deployment): TEST `https://ipozahulbphrgvzoikss.supabase.co/functions/v1/hs-billing-webhook`; LIVE `https://pdtsjtzmuxggbxvypcis.supabase.co/functions/v1/hs-billing-webhook`. LIVE is hard locked in the Edge entrypoint. Existing webhooks are retained.
- Separate independent callback HMAC secrets are installed directly into protected server environments: Central `ZANG_BILLING_CALLBACK_SECRET_TEST` / `ZANG_BILLING_CALLBACK_SECRET_LIVE`, corresponding ZANG `HS_BILLING_WEBHOOK_SECRET`. Not the App Key. Exact UTF-8 body, timestamp, HMAC SHA-256, fixed event ID, 300-second delivery window, bounded body, environment/app/offer/amount/customer/identifier checks. 2xx follows successful RPC commit; failed RPC returns 503 for retry. No secret, entire payload or customer data logged.
- Local server-side Checkout Session mapping must be persisted before customer receives checkout URL. An unmapped event retries instead of granting. Candidate checkout remains hard disabled; production-only Central API cannot be called by test checkout.
- Review-only SQL: add checkout mapping, durable inbox (including review queue), unique PI/invoice paid ledger, current paid-period projection. Service-role only, RLS enabled, single transaction, scoped advisory locks. One confirmed +5h grant = 18,000 seconds. Monthly first/renewed paid periods update only matched owner and do not reset recorded usage. Old/cross-plan/overlapping events or legacy paid profiles require reconciliation. Cancellation keeps already paid time, failed payment grants nothing, refunds/disputes are held for manual review with no automatic deduction; prior refund/dispute blocks a subsequent grant. Annual paid periods are deliberately held for agreed allocation policy.
- Public HTTP payload is authenticated before DB access. RPC is server-only. Test/Live secrets and environments must never be mixed.
- The paid-period and bonus results are not yet wired to production usage processing: this requires the previous atomic reservation candidate, common quota/seat logic, non-destructive migration and coordinated deployment. Do not deploy the production receiver independently with the legacy quota code.

## Verification and release gates

- `node --test test-*.mjs` in original handoff: 28/28.
- Actual Central candidate `signCallback` → ZANG HMAC receiving function with synthetic local transport: PASS.
- Execute `signed-receiver.sql` plus `signed-receiver-assertions.sql` in one explicit BEGIN/ROLLBACK exclusively on existing zang-test; tests verify no permanent objects or fixture users remain. Concurrent independent sessions and real server-to-server callback not yet tested.
- Central must provide approved existing TEST API URL and five mode-specific prices/catalogue, distinct callback credentials, its reviewed/outbox migration, worker scheduling/monitoring and test event generation. Avoid enabling LIVE or changing existing Stripe destinations.
- Commercial/legal review remains pending. Annual 10/35-hour monthly allocation, rollover, shared Team seats, immediate cancellation and partial refunds still need approved policy; review queue needs owner and operational replay/reconciliation process. Existing paid users and legacy provider history must be reconciled rather than overwritten.
- Central source review: recurring duplicate protection is per offer and not a serialized customer-wide purchase lock; overlapping subscriptions could be charged even though ZANG holds entitlement. Central's race around same-idempotency checkout insertion/expiration and shared app webhook retries need review. No Central changes made here.
