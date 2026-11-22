-- Provider-neutral AI usage limits and protected billing fields.
-- Additive. Contains no payment-provider code. Review and run on an isolated test project first.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS plan text NOT NULL DEFAULT 'free',
  ADD COLUMN IF NOT EXISTS stripe_customer_id text,
  ADD COLUMN IF NOT EXISTS stripe_subscription_id text,
  ADD COLUMN IF NOT EXISTS subscription_status text,
  ADD COLUMN IF NOT EXISTS current_period_start timestamptz,
  ADD COLUMN IF NOT EXISTS current_period_end timestamptz,
  ADD COLUMN IF NOT EXISTS cancel_at_period_end boolean NOT NULL DEFAULT false;

-- Billing fields can only be changed by trusted server code, never by a signed-in browser user.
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
    ELSIF NEW.plan IS DISTINCT FROM OLD.plan
      OR NEW.stripe_customer_id IS DISTINCT FROM OLD.stripe_customer_id
      OR NEW.stripe_subscription_id IS DISTINCT FROM OLD.stripe_subscription_id
      OR NEW.subscription_status IS DISTINCT FROM OLD.subscription_status
      OR NEW.current_period_start IS DISTINCT FROM OLD.current_period_start
      OR NEW.current_period_end IS DISTINCT FROM OLD.current_period_end
      OR NEW.cancel_at_period_end IS DISTINCT FROM OLD.cancel_at_period_end THEN
      RAISE EXCEPTION 'Billing fields can only be changed by trusted server operations';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS protect_profile_billing_fields ON public.profiles;
CREATE TRIGGER protect_profile_billing_fields
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.protect_profile_billing_fields();

CREATE TABLE IF NOT EXISTS public.ai_usage_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  meeting_id uuid NOT NULL,
  period_start date NOT NULL,
  duration_seconds integer NOT NULL CHECK (duration_seconds > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, meeting_id, period_start)
);
CREATE INDEX IF NOT EXISTS ai_usage_events_user_period_idx ON public.ai_usage_events(user_id, period_start);
ALTER TABLE public.ai_usage_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ai_usage_events FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.ai_usage_events TO service_role;

CREATE OR REPLACE FUNCTION public.reserve_meeting_ai_usage(
  p_user_id uuid, p_meeting_id uuid, p_period_start date,
  p_monthly_limit integer, p_duration_seconds integer, p_monthly_seconds_limit integer
)
RETURNS TABLE(allowed boolean, used_count integer, limit_count integer, used_seconds integer, seconds_limit integer, reason text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  current_status text;
  current_count integer;
  current_seconds integer;
  legacy_count integer := 0;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Only trusted server operations may reserve AI usage';
  END IF;
  IF p_monthly_limit < 1 THEN RAISE EXCEPTION 'Monthly limit must be positive'; END IF;
  IF p_duration_seconds < 1 THEN RAISE EXCEPTION 'Audio duration must be positive'; END IF;
  IF p_monthly_seconds_limit IS NOT NULL AND p_monthly_seconds_limit < 1 THEN
    RAISE EXCEPTION 'Monthly audio limit must be positive';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user_id::text || p_period_start::text, 0));

  -- Keep the current month's usage recorded by the older counter, without inventing durations.
  IF pg_catalog.to_regclass('public.usage') IS NOT NULL THEN
    EXECUTE 'SELECT count(*)::integer FROM public.usage AS old
      WHERE old.user_id=$1 AND old.period_start=$2
      AND NOT EXISTS (SELECT 1 FROM public.ai_usage_events AS fresh
        WHERE fresh.user_id=old.user_id AND fresh.meeting_id=old.meeting_id AND fresh.period_start=old.period_start)'
    INTO legacy_count USING p_user_id, p_period_start;
  END IF;

  SELECT m.status INTO current_status FROM public.meetings AS m WHERE m.id = p_meeting_id AND m.user_id = p_user_id;
  IF NOT FOUND THEN
    RETURN QUERY SELECT false, 0, p_monthly_limit, 0, p_monthly_seconds_limit, 'meeting_not_found'::text;
    RETURN;
  END IF;
  IF current_status = 'completed' OR EXISTS (
    SELECT 1 FROM public.ai_usage_events AS u
     WHERE u.user_id = p_user_id AND u.meeting_id = p_meeting_id AND u.period_start = p_period_start
  ) THEN
    SELECT count(*)::integer, coalesce(sum(u.duration_seconds), 0)::integer INTO current_count, current_seconds
      FROM public.ai_usage_events AS u WHERE u.user_id = p_user_id AND u.period_start = p_period_start;
    current_count := current_count + legacy_count;
    RETURN QUERY SELECT false, current_count, p_monthly_limit, current_seconds, p_monthly_seconds_limit, 'already_processed'::text;
    RETURN;
  END IF;

  SELECT count(*)::integer, coalesce(sum(u.duration_seconds), 0)::integer INTO current_count, current_seconds
    FROM public.ai_usage_events AS u WHERE u.user_id = p_user_id AND u.period_start = p_period_start;
  current_count := current_count + legacy_count;
  IF current_count >= p_monthly_limit THEN
    RETURN QUERY SELECT false, current_count, p_monthly_limit, current_seconds, p_monthly_seconds_limit, 'monthly_limit_reached'::text;
    RETURN;
  END IF;
  IF p_monthly_seconds_limit IS NOT NULL AND current_seconds + p_duration_seconds > p_monthly_seconds_limit THEN
    RETURN QUERY SELECT false, current_count, p_monthly_limit, current_seconds, p_monthly_seconds_limit, 'monthly_audio_limit_reached'::text;
    RETURN;
  END IF;

  INSERT INTO public.ai_usage_events(user_id, meeting_id, period_start, duration_seconds)
  VALUES (p_user_id, p_meeting_id, p_period_start, p_duration_seconds);
  UPDATE public.meetings SET status = 'processing', updated_at = now() WHERE id = p_meeting_id AND user_id = p_user_id;
  RETURN QUERY SELECT true, current_count + 1, p_monthly_limit, current_seconds + p_duration_seconds, p_monthly_seconds_limit, 'reserved'::text;
END;
$$;
REVOKE ALL ON FUNCTION public.reserve_meeting_ai_usage(uuid, uuid, date, integer, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_meeting_ai_usage(uuid, uuid, date, integer, integer, integer) TO service_role;

-- process-meeting calls claim_meeting_processing, but no file in this repository defined it.
-- Create it only if the database does not already have one, so an existing definition is never replaced.
CREATE TABLE IF NOT EXISTS public.meeting_processing_claims (
  meeting_id uuid PRIMARY KEY REFERENCES public.meetings(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  audio_path text NOT NULL,
  claimed_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.meeting_processing_claims ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.meeting_processing_claims FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.meeting_processing_claims TO service_role;

DO $do$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public' AND p.proname = 'claim_meeting_processing'
  ) THEN
    EXECUTE $fn$
      CREATE FUNCTION public.claim_meeting_processing(p_user_id uuid, p_meeting_id uuid, p_audio_path text)
      RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $body$
      DECLARE inserted integer;
      BEGIN
        IF auth.role() IS DISTINCT FROM 'service_role' THEN
          RAISE EXCEPTION 'Only trusted server operations may claim meeting processing';
        END IF;
        IF NOT EXISTS (SELECT 1 FROM public.meetings AS m WHERE m.id = p_meeting_id AND m.user_id = p_user_id) THEN
          RETURN false;
        END IF;
        INSERT INTO public.meeting_processing_claims(meeting_id, user_id, audio_path)
        VALUES (p_meeting_id, p_user_id, p_audio_path) ON CONFLICT (meeting_id) DO NOTHING;
        GET DIAGNOSTICS inserted = ROW_COUNT;
        RETURN inserted = 1;
      END;
      $body$
    $fn$;
    EXECUTE 'REVOKE ALL ON FUNCTION public.claim_meeting_processing(uuid, uuid, text) FROM PUBLIC, anon, authenticated';
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.claim_meeting_processing(uuid, uuid, text) TO service_role';
  END IF;
END
$do$;
