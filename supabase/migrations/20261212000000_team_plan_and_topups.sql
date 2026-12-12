-- Team plan hours and the "+5 hours" time top-up (docs/BILLING.md, AGENTS.md "Утверждённые
-- требования бизнеса"). Additive, provider-neutral. Review and run on an isolated test project
-- first, same as 20261122000000_ai_usage_limits.sql.
--
-- The Team plan itself needs no new column: usage-quota.js already distinguishes it by
-- profiles.plan = 'team' (added by 20261122000000_ai_usage_limits.sql) with 35 hours/month,
-- the same current_period_start/current_period_end columns used for Freelance. This migration
-- only adds the top-up balance those limits now combine with.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS bonus_seconds_balance integer NOT NULL DEFAULT 0;
ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_bonus_seconds_balance_check,
  ADD CONSTRAINT profiles_bonus_seconds_balance_check CHECK (bonus_seconds_balance >= 0);

-- Extend the existing billing-fields trigger (20261122000000_ai_usage_limits.sql) to protect
-- this column the same way: only service_role/postgres/supabase_admin (trusted server code)
-- may change it, never a signed-in browser user via PostgREST.
CREATE OR REPLACE FUNCTION public.protect_profile_billing_fields()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  IF current_user NOT IN ('service_role', 'postgres', 'supabase_admin') THEN
    IF TG_OP = 'INSERT' THEN
      NEW.plan := 'free';
      NEW.stripe_customer_id := NULL;
      NEW.stripe_subscription_id := NULL;
      NEW.subscription_status := NULL;
      NEW.current_period_start := NULL;
      NEW.current_period_end := NULL;
      NEW.cancel_at_period_end := false;
      NEW.bonus_seconds_balance := 0;
    ELSIF NEW.plan IS DISTINCT FROM OLD.plan
      OR NEW.stripe_customer_id IS DISTINCT FROM OLD.stripe_customer_id
      OR NEW.stripe_subscription_id IS DISTINCT FROM OLD.stripe_subscription_id
      OR NEW.subscription_status IS DISTINCT FROM OLD.subscription_status
      OR NEW.current_period_start IS DISTINCT FROM OLD.current_period_start
      OR NEW.current_period_end IS DISTINCT FROM OLD.current_period_end
      OR NEW.cancel_at_period_end IS DISTINCT FROM OLD.cancel_at_period_end
      OR NEW.bonus_seconds_balance IS DISTINCT FROM OLD.bonus_seconds_balance THEN
      RAISE EXCEPTION 'Billing fields can only be changed by trusted server operations';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
-- Trigger already exists from 20261122000000_ai_usage_limits.sql; CREATE OR REPLACE FUNCTION
-- above is enough to pick up the new column, no need to drop/recreate the trigger itself.

-- Idempotency ledger for confirmed time top-up purchases, mirroring subscription_events
-- (20261122010000_subscription_events.sql) so the same provider event id can never be applied
-- twice, including on provider retries or duplicate webhook delivery.
CREATE TABLE IF NOT EXISTS public.topup_events (
  provider text NOT NULL,
  event_id text NOT NULL,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  seconds_added integer NOT NULL CHECK (seconds_added > 0),
  processed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (provider, event_id)
);
ALTER TABLE public.topup_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.topup_events FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.topup_events TO service_role;

-- Applies one confirmed time top-up exactly once per (provider, event_id). Returns true when
-- applied, false when this event id was already processed (idempotent — safe to call again on
-- a retried or duplicated webhook). Never resets bonus_seconds_balance, only adds to it, so
-- already-recorded consumption (consume_bonus_seconds, below) is preserved.
CREATE OR REPLACE FUNCTION public.apply_time_topup(
  p_provider text, p_event_id text, p_user_id uuid, p_seconds integer
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE inserted integer;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Only trusted server operations may apply a time top-up';
  END IF;
  -- Fails closed on an unexpected amount rather than guessing at a price for a package GERCON
  -- has not been confirmed to offer. Keep in sync with TIME_TOPUP_SECONDS in usage-quota.js.
  IF p_seconds IS DISTINCT FROM 18000 THEN
    RAISE EXCEPTION 'Unsupported top-up amount: only the approved +5 hour package is handled';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user_id::text, 2));
  INSERT INTO public.topup_events(provider, event_id, user_id, seconds_added)
  VALUES (p_provider, p_event_id, p_user_id, p_seconds) ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS inserted = ROW_COUNT;
  IF inserted = 0 THEN RETURN false; END IF;

  UPDATE public.profiles SET bonus_seconds_balance = bonus_seconds_balance + p_seconds, updated_at = now()
   WHERE id = p_user_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Profile not found'; END IF;
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.apply_time_topup(text, text, uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_time_topup(text, text, uuid, integer) TO service_role;

-- Spends bonus seconds a meeting actually used (process-meeting/index.ts calls this, with the
-- amount from computeBonusConsumption in usage-quota.js, right after reserve_meeting_ai_usage
-- admits a meeting whose combined base+bonus reservation dipped into the bonus). Floors at zero
-- instead of raising, so it can never make the balance negative even if called twice for the
-- same meeting; the real double-spend guard is reserve_meeting_ai_usage's own per-meeting
-- idempotency (a meeting can only be reserved once).
CREATE OR REPLACE FUNCTION public.consume_bonus_seconds(p_user_id uuid, p_seconds integer)
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE new_balance integer;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Only trusted server operations may spend bonus seconds';
  END IF;
  IF p_seconds IS NULL OR p_seconds < 0 THEN RAISE EXCEPTION 'Seconds to spend must not be negative'; END IF;
  IF p_seconds = 0 THEN
    SELECT bonus_seconds_balance INTO new_balance FROM public.profiles WHERE id = p_user_id;
    RETURN coalesce(new_balance, 0);
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user_id::text, 2));
  UPDATE public.profiles SET bonus_seconds_balance = GREATEST(bonus_seconds_balance - p_seconds, 0), updated_at = now()
   WHERE id = p_user_id
   RETURNING bonus_seconds_balance INTO new_balance;
  IF NOT FOUND THEN RAISE EXCEPTION 'Profile not found'; END IF;
  RETURN new_balance;
END;
$$;
REVOKE ALL ON FUNCTION public.consume_bonus_seconds(uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_bonus_seconds(uuid, integer) TO service_role;
