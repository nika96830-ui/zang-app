-- ZANG / GERCON migration preflight only (not a migration).
-- Run against the existing ZANG production schema using a read-only connection.
-- No customer identifiers, tokens, payment amounts, or row-level data returned.
-- Never use this output to cancel a subscription, clear a profile, or delete history.
-- The legacy provider's authoritative subscription state must be reconciled separately.
WITH profile_counts AS (
  SELECT
    count(*) FILTER (
      WHERE nullif(lemon_subscription_id, '') IS NOT NULL
    ) AS linked_subscriptions,
    count(*) FILTER (
      WHERE nullif(lemon_customer_id, '') IS NOT NULL
    ) AS linked_customers,
    count(*) FILTER (
      WHERE nullif(lemon_subscription_id, '') IS NOT NULL
        AND subscription_status IN ('active', 'trialing')
    ) AS linked_active_or_trialing,
    count(*) FILTER (
      WHERE nullif(lemon_subscription_id, '') IS NOT NULL
        AND subscription_status IN ('active', 'trialing')
        AND current_period_start <= now()
        AND current_period_end > now()
    ) AS linked_current_period,
    count(*) FILTER (
      WHERE nullif(lemon_subscription_id, '') IS NOT NULL
        AND subscription_status IN ('active', 'trialing')
        AND (current_period_start IS NULL OR current_period_end IS NULL
          OR current_period_start > now() OR current_period_end <= now()
          OR current_period_end <= current_period_start)
    ) AS linked_period_needs_reconciliation
  FROM public.profiles
), checkout_counts AS (
  SELECT
    count(*) AS historical_checkout_intents,
    count(*) FILTER (
      WHERE expires_at > now() AND subscription_id IS NULL
    ) AS unexpired_unlinked_intents
  FROM public.lemon_checkout_intents
), webhook_counts AS (
  SELECT count(*) AS historical_webhook_events
  FROM public.lemon_webhook_events
)
SELECT
  p.*, c.*, w.*,
  CASE
    WHEN p.linked_active_or_trialing > 0 OR c.unexpired_unlinked_intents > 0
      THEN 'HOLD_LOCAL_RECONCILIATION'
    WHEN p.linked_subscriptions > 0 OR p.linked_customers > 0
      OR c.historical_checkout_intents > 0 OR w.historical_webhook_events > 0
      THEN 'REVIEW_HISTORY_AND_PROVIDER_STATE'
    ELSE 'NO_LOCAL_LEGACY_RECORDS_PROVIDER_STATE_UNVERIFIED'
  END AS retirement_gate
FROM profile_counts p CROSS JOIN checkout_counts c CROSS JOIN webhook_counts w;
