-- Provider-neutral subscription state update. No payment provider specifics.
-- A webhook handler (service role) calls apply_subscription_event after verifying the provider signature.

CREATE TABLE IF NOT EXISTS public.subscription_events (
  provider text NOT NULL,
  event_id text NOT NULL,
  event_type text NOT NULL,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  processed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (provider, event_id)
);
ALTER TABLE public.subscription_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.subscription_events FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.subscription_events TO service_role;

-- Returns true when applied, false when this event id was already processed (idempotent).
CREATE OR REPLACE FUNCTION public.apply_subscription_event(
  p_provider text, p_event_id text, p_event_type text, p_user_id uuid,
  p_plan text, p_status text, p_period_start timestamptz, p_period_end timestamptz,
  p_cancel_at_period_end boolean
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE inserted integer;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Only trusted server operations may change subscriptions';
  END IF;
  IF p_plan NOT IN ('free', 'freelance', 'team') THEN RAISE EXCEPTION 'Unsupported plan'; END IF;
  IF p_status NOT IN ('active', 'trialing', 'past_due', 'canceled', 'expired') THEN RAISE EXCEPTION 'Unsupported status'; END IF;
  IF p_plan <> 'free' AND p_status IN ('active', 'trialing')
     AND (p_period_start IS NULL OR p_period_end IS NULL OR p_period_end <= p_period_start) THEN
    RAISE EXCEPTION 'A paid active subscription needs a valid billing period';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user_id::text, 1));
  INSERT INTO public.subscription_events(provider, event_id, event_type, user_id)
  VALUES (p_provider, p_event_id, p_event_type, p_user_id) ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS inserted = ROW_COUNT;
  IF inserted = 0 THEN RETURN false; END IF;

  UPDATE public.profiles SET plan = p_plan, subscription_status = p_status,
         current_period_start = p_period_start, current_period_end = p_period_end,
         cancel_at_period_end = coalesce(p_cancel_at_period_end, false), updated_at = now()
   WHERE id = p_user_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Profile not found'; END IF;
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.apply_subscription_event(text, text, text, uuid, text, text, timestamptz, timestamptz, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_subscription_event(text, text, text, uuid, text, text, timestamptz, timestamptz, boolean) TO service_role;
