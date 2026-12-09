# ZANG App — VibeRaven audit remediation (review only)

Base: `nika96830-ui/zang-app` main `252c7dcd0b7f5d271bd617174b439ecfd02046a5`. Findings: concurrent direct checkout, lost customer mapping, stale subscription events, fresh migration ordering, task ownership. The previous usage advisory lock is preserved.

This branch contains only the audit remediation patch (15 source/test/migration changes and this review note). It does not contain unpublished local UI changes or the central billing supplier adapter. Direct legacy checkout is retired in this candidate (410); the legacy webhook returns retryable 503. Do not deploy until existing obligations and replacement routing are reconciled. Central billing checkout, canonical customer mapping, idempotency and signature/event contracts require separate validation. No live payment activation.

Review-only: no production deploy, no production migration, no merge. The new SQL ordering tests are prepared but must run against isolated PostgreSQL; reconcile existing migration history before any database deployment. Local base plus patch: 20/20 Node tests passed. Full integration and fresh Supabase reset remain open.
