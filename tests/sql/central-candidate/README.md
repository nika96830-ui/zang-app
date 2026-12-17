# HS Simple Billing Central v1.2 — atomic ledger review candidate

Date: 17 December 2026. Repository: nika96830-ui/zang-app. Parent candidate c58a41684f290ac7bc929c2cf635a80aa1df214c (draft PR #19). The test database is the existing isolated zang-test project. Do not execute these files on production; they are not release migrations.

## Verified central catalogue

A separately authorized, short-lived diagnostic in ZANG's production Edge Function environment made a single authenticated GET to the central offers endpoint. The response was HTTP 200 and all five active EUR offers matched the published amounts, IDs and kinds. An unauthorized invocation returned 403. The diagnostic was replaced with a disabled stub (version 2, JWT verification on); all pre-existing functions retained their versions. No Checkout session, payment, customer record read or subscription write was made. The app credential is not recorded here.

## SQL finding and review-only remediation

The PR #17 quota prototype reserves usage and spends purchased bonus seconds in separate RPCs. Its ceiling also counts spent bonus seconds in period usage while subtracting those same seconds from the available balance. This can reject still-available paid time, and separation leaves a race/failure boundary.

[atomic-ledger.sql](atomic-ledger.sql) separates payment transaction identity from delivery identity, uses service-only permissions, records all confirmed delivery IDs, and combines allowance reservation and bonus debit in one database transaction. It derives the plan and period from a locked profile, uses the existing reservation and top-up locks, rejects identity conflicts, and refuses unagreed annual allowance windows. It deliberately does not parse any GERCON wire payload, accept webhooks, reverse refunds, or enable payment. This is not a complete Team shared-seat model. Existing direct-provider history is not modified. The candidate cannot be wired to a live handler until the migration and server rollout are coordinated, and the vendor confirms stable transaction/refund IDs and exact signed event format.

## Executed evidence

In the existing isolated zang-test database, the exact SQL candidate followed by [atomic-ledger-assertions.sql](atomic-ledger-assertions.sql) was executed in one transaction with a short lock/statement timeout and mandatory ROLLBACK. Explicit PASS covered restricted grants, one topup per transaction even with different delivery IDs, delivery identity conflicts and history, two separate topups, base/bonus boundary, duplicate reservation, exhaustion, tenant isolation, 35-hour Team limit and fail-closed annual period. A separate read confirmed both candidate tables and both RPCs absent and zero synthetic users, topups or usage rows. Concurrent independent-session stress testing is still required; transaction-level serial checks alone do not prove real parallel execution.

Reproduce only on the approved test project:

1. Confirm prerequisite profile bonus column, topup ledger and existing service-only RPCs from PR #17.
2. Execute BEGIN, SET LOCAL lock_timeout='4s', SET LOCAL statement_timeout='20s', both SQL files in order, then ROLLBACK in a single SQL request.
3. Verify candidate objects and synthetic data absent after rollback.

Local PR #19 snapshot: npm test 25/25, TypeScript and Vite build passed; Vite emitted an existing chunk-size warning. This candidate is not applied, merged, deployed, or connected to a billing webhook. Production schema differs from zang-test. Before release, reconcile PRs #13 and #16–18, validate historical provider and subscription mappings, sign merchant/tax/consumer terms, and complete real TEST E2E and rollback review.
