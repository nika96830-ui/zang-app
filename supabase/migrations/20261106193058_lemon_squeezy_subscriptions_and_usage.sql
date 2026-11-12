-- Prepared locally; requires review and an isolated test run before remote application.
-- Supports both the legacy billing branch and the inspected production-shaped schema.
-- Additive: retain legacy Stripe data until existing subscriptions have been audited.
ALTER TABLE public.profiles
 ADD COLUMN IF NOT EXISTS plan text DEFAULT 'free',
 ADD COLUMN IF NOT EXISTS subscription_status text,
 ADD COLUMN IF NOT EXISTS current_period_start timestamptz,
 ADD COLUMN IF NOT EXISTS current_period_end timestamptz,
 ADD COLUMN IF NOT EXISTS cancel_at_period_end boolean NOT NULL DEFAULT false,
 ADD COLUMN IF NOT EXISTS lemon_customer_id text,
 ADD COLUMN IF NOT EXISTS lemon_subscription_id text,
 ADD COLUMN IF NOT EXISTS lemon_updated_at timestamptz;
CREATE UNIQUE INDEX IF NOT EXISTS profiles_lemon_subscription_idx
 ON public.profiles(lemon_subscription_id) WHERE lemon_subscription_id IS NOT NULL;

CREATE TABLE public.lemon_checkout_intents (
 id uuid PRIMARY KEY,
 user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 created_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL,
 subscription_id text,
 CHECK (expires_at > created_at)
);
CREATE INDEX lemon_checkout_intents_user_idx ON public.lemon_checkout_intents(user_id);
ALTER TABLE public.lemon_checkout_intents ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.lemon_checkout_intents FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.lemon_checkout_intents TO service_role;

CREATE TABLE public.lemon_webhook_events (
 event_id text PRIMARY KEY,
 event_type text NOT NULL,
 processed_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.lemon_webhook_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.lemon_webhook_events FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.lemon_webhook_events TO service_role;

CREATE FUNCTION public.protect_lemon_fields() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
 IF current_user NOT IN ('service_role','postgres','supabase_admin') THEN
  IF TG_OP = 'INSERT' THEN
   NEW.plan := 'free';
   NEW.subscription_status := NULL;
   NEW.current_period_start := NULL;
   NEW.current_period_end := NULL;
   NEW.cancel_at_period_end := false;
   NEW.lemon_customer_id := NULL;
   NEW.lemon_subscription_id := NULL;
   NEW.lemon_updated_at := NULL;
  ELSIF NEW.plan IS DISTINCT FROM OLD.plan
    OR NEW.subscription_status IS DISTINCT FROM OLD.subscription_status
    OR NEW.current_period_start IS DISTINCT FROM OLD.current_period_start
    OR NEW.current_period_end IS DISTINCT FROM OLD.current_period_end
    OR NEW.cancel_at_period_end IS DISTINCT FROM OLD.cancel_at_period_end
    OR NEW.lemon_customer_id IS DISTINCT FROM OLD.lemon_customer_id
    OR NEW.lemon_subscription_id IS DISTINCT FROM OLD.lemon_subscription_id
    OR NEW.lemon_updated_at IS DISTINCT FROM OLD.lemon_updated_at THEN
   RAISE EXCEPTION 'Payment fields are server-managed';
  END IF;
 END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER protect_lemon_fields BEFORE INSERT OR UPDATE ON public.profiles
 FOR EACH ROW EXECUTE FUNCTION public.protect_lemon_fields();

-- Profile update, consumed checkout reference, and deduplication are one transaction.
CREATE FUNCTION public.apply_lemon_subscription(
 p_user_id uuid, p_event_id text, p_event_type text, p_intent_id uuid, p_state jsonb
) RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
 profile public.profiles%ROWTYPE;
 intent public.lemon_checkout_intents%ROWTYPE;
 incoming_subscription_id text := p_state->>'subscription_id';
 source_updated timestamptz := (p_state->>'provider_updated_at')::timestamptz;
BEGIN
 IF current_user NOT IN ('service_role','postgres','supabase_admin') THEN
  RAISE EXCEPTION 'Server access required';
 END IF;
 SELECT * INTO STRICT profile FROM public.profiles WHERE id = p_user_id FOR UPDATE;
 IF EXISTS (SELECT 1 FROM public.lemon_webhook_events WHERE event_id = p_event_id) THEN RETURN; END IF;
 IF incoming_subscription_id IS NULL OR incoming_subscription_id !~ '^[0-9]+$' OR source_updated IS NULL THEN
  RAISE EXCEPTION 'Invalid subscription state';
 END IF;
 IF profile.lemon_subscription_id IS DISTINCT FROM incoming_subscription_id THEN
  -- Never overwrite an existing subscription or silently migrate Stripe customers.
  IF profile.lemon_subscription_id IS NOT NULL AND profile.subscription_status NOT IN ('expired','canceled') THEN
   RAISE EXCEPTION 'Another subscription is linked';
  END IF;
  IF (to_jsonb(profile)->>'stripe_subscription_id') IS NOT NULL AND profile.subscription_status IN ('active','trialing','past_due','unpaid') THEN
   RAISE EXCEPTION 'Legacy subscription needs review';
  END IF;
  SELECT * INTO STRICT intent FROM public.lemon_checkout_intents WHERE id = p_intent_id FOR UPDATE;
  IF intent.user_id <> p_user_id OR (intent.subscription_id IS NOT NULL AND intent.subscription_id <> incoming_subscription_id) THEN
   RAISE EXCEPTION 'Invalid checkout reference';
  END IF;
  UPDATE public.lemon_checkout_intents SET subscription_id = incoming_subscription_id WHERE id = p_intent_id;
 END IF;
 IF profile.lemon_subscription_id = incoming_subscription_id AND profile.lemon_updated_at > source_updated THEN
  INSERT INTO public.lemon_webhook_events(event_id,event_type) VALUES(p_event_id,p_event_type) ON CONFLICT DO NOTHING;
  RETURN;
 END IF;
 IF p_state->>'plan' NOT IN ('free','freelance') THEN RAISE EXCEPTION 'Invalid plan'; END IF;
 UPDATE public.profiles SET
  lemon_subscription_id = incoming_subscription_id,
  lemon_customer_id = p_state->>'customer_id',
  lemon_updated_at = source_updated,
  plan = p_state->>'plan',
  subscription_status = p_state->>'subscription_status',
  current_period_start = (p_state->>'current_period_start')::timestamptz,
  current_period_end = (p_state->>'current_period_end')::timestamptz,
  cancel_at_period_end = (p_state->>'cancel_at_period_end')::boolean,
  updated_at = now()
 WHERE id = p_user_id;
 INSERT INTO public.lemon_webhook_events(event_id,event_type) VALUES(p_event_id,p_event_type) ON CONFLICT DO NOTHING;
END; $$;
REVOKE ALL ON FUNCTION public.apply_lemon_subscription(uuid,text,text,uuid,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_lemon_subscription(uuid,text,text,uuid,jsonb) TO service_role;

-- Provider-neutral audio allowance; old usage rows remain untouched.
CREATE TABLE IF NOT EXISTS public.ai_usage_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  meeting_id uuid NOT NULL,
  period_start date NOT NULL,
  duration_seconds integer NOT NULL CHECK (duration_seconds > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, meeting_id, period_start)
);
CREATE INDEX IF NOT EXISTS ai_usage_events_user_period_idx
  ON public.ai_usage_events(user_id, period_start);
ALTER TABLE public.ai_usage_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ai_usage_events FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.ai_usage_events TO service_role;

CREATE OR REPLACE FUNCTION public.reserve_meeting_ai_usage(
  p_user_id uuid,
  p_meeting_id uuid,
  p_period_start date,
  p_monthly_limit integer,
  p_duration_seconds integer,
  p_monthly_seconds_limit integer
)
RETURNS TABLE(
  allowed boolean,
  used_count integer,
  limit_count integer,
  used_seconds integer,
  seconds_limit integer,
  reason text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  current_status text;
  current_count integer;
  current_seconds integer;
  legacy_count integer := 0;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Only trusted server operations may reserve AI usage';
  END IF;
  IF p_monthly_limit < 1 THEN
    RAISE EXCEPTION 'Monthly limit must be positive';
  END IF;
  IF p_duration_seconds < 1 THEN
    RAISE EXCEPTION 'Audio duration must be positive';
  END IF;
  IF p_monthly_seconds_limit IS NOT NULL AND p_monthly_seconds_limit < 1 THEN
    RAISE EXCEPTION 'Monthly audio limit must be positive';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_user_id::text || p_period_start::text, 0)
  );

  -- Keep the current month's old Free usage without inventing audio durations.
  IF pg_catalog.to_regclass('public.usage') IS NOT NULL THEN
    EXECUTE 'SELECT count(*)::integer FROM public.usage AS old
      WHERE old.user_id=$1 AND old.period_start=$2
      AND NOT EXISTS (SELECT 1 FROM public.ai_usage_events AS fresh
        WHERE fresh.user_id=old.user_id AND fresh.meeting_id=old.meeting_id AND fresh.period_start=old.period_start)'
    INTO legacy_count USING p_user_id, p_period_start;
  END IF;

  SELECT m.status INTO current_status
    FROM public.meetings AS m
   WHERE m.id = p_meeting_id AND m.user_id = p_user_id;
  IF NOT FOUND THEN
    RETURN QUERY SELECT false, 0, p_monthly_limit, 0, p_monthly_seconds_limit, 'meeting_not_found'::text;
    RETURN;
  END IF;
  IF current_status = 'completed' OR EXISTS (
    SELECT 1 FROM public.ai_usage_events AS u
     WHERE u.user_id = p_user_id
       AND u.meeting_id = p_meeting_id
       AND u.period_start = p_period_start
  ) THEN
    SELECT count(*)::integer, coalesce(sum(u.duration_seconds), 0)::integer
      INTO current_count, current_seconds
      FROM public.ai_usage_events AS u
     WHERE u.user_id = p_user_id AND u.period_start = p_period_start;
    current_count := current_count + legacy_count;
    RETURN QUERY SELECT false, current_count, p_monthly_limit, current_seconds, p_monthly_seconds_limit, 'already_processed'::text;
    RETURN;
  END IF;

  SELECT count(*)::integer, coalesce(sum(u.duration_seconds), 0)::integer
    INTO current_count, current_seconds
    FROM public.ai_usage_events AS u
   WHERE u.user_id = p_user_id AND u.period_start = p_period_start;
  current_count := current_count + legacy_count;
  IF current_count >= p_monthly_limit THEN
    RETURN QUERY SELECT false, current_count, p_monthly_limit, current_seconds, p_monthly_seconds_limit, 'monthly_limit_reached'::text;
    RETURN;
  END IF;
  IF p_monthly_seconds_limit IS NOT NULL
    AND current_seconds + p_duration_seconds > p_monthly_seconds_limit THEN
    RETURN QUERY SELECT false, current_count, p_monthly_limit, current_seconds, p_monthly_seconds_limit, 'monthly_audio_limit_reached'::text;
    RETURN;
  END IF;

  INSERT INTO public.ai_usage_events(user_id, meeting_id, period_start, duration_seconds)
  VALUES (p_user_id, p_meeting_id, p_period_start, p_duration_seconds);

  UPDATE public.meetings
     SET status = 'processing', updated_at = now()
   WHERE id = p_meeting_id AND user_id = p_user_id;

  RETURN QUERY SELECT true, current_count + 1, p_monthly_limit, current_seconds + p_duration_seconds, p_monthly_seconds_limit, 'reserved'::text;
END;
$$;
REVOKE ALL ON FUNCTION public.reserve_meeting_ai_usage(uuid, uuid, date, integer, integer, integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_meeting_ai_usage(uuid, uuid, date, integer, integer, integer)
  TO service_role;
