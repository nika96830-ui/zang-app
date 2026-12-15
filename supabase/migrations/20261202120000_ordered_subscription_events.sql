-- ZANG: provider-neutral ordered access projection. No Stripe writes or provider credentials.
-- Deploy only with the approved central contract and after reconciling existing paid profiles.
CREATE TABLE IF NOT EXISTS public.subscription_event_cursor (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  provider text NOT NULL,
  subscription_id text NOT NULL,
  occurred_at timestamptz NOT NULL,
  event_id text NOT NULL
);
ALTER TABLE public.subscription_event_cursor ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.subscription_event_cursor FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.subscription_event_cursor TO service_role;
CREATE TABLE IF NOT EXISTS public.subscription_per_id_cursor (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  provider text NOT NULL,
  subscription_id text NOT NULL,
  occurred_at timestamptz NOT NULL,
  event_id text NOT NULL,
  PRIMARY KEY(user_id, provider, subscription_id)
);
ALTER TABLE public.subscription_per_id_cursor ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.subscription_per_id_cursor FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.subscription_per_id_cursor TO service_role;
ALTER TABLE public.subscription_events ADD COLUMN IF NOT EXISTS occurred_at timestamptz;
ALTER TABLE public.subscription_events ADD COLUMN IF NOT EXISTS subscription_id text;
ALTER TABLE public.subscription_events ADD COLUMN IF NOT EXISTS outcome text;
-- Old callers cannot supply ordering metadata. Fail closed rather than regress a profile.
REVOKE EXECUTE ON FUNCTION public.apply_subscription_event(text,text,text,uuid,text,text,timestamptz,timestamptz,boolean) FROM service_role;
CREATE OR REPLACE FUNCTION public.apply_ordered_subscription_event(
  p_provider text, p_event_id text, p_event_type text, p_user_id uuid,
  p_plan text, p_status text, p_period_start timestamptz, p_period_end timestamptz,
  p_cancel_at_period_end boolean, p_occurred_at timestamptz, p_subscription_id text
) RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE inserted integer; cur public.subscription_event_cursor%ROWTYPE; subcur public.subscription_per_id_cursor%ROWTYPE; profile public.profiles%ROWTYPE; receipt public.subscription_events%ROWTYPE;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Trusted server only'; END IF;
  IF p_user_id IS NULL OR nullif(btrim(p_provider),'') IS NULL OR nullif(btrim(p_event_id),'') IS NULL
     OR nullif(btrim(p_event_type),'') IS NULL OR nullif(btrim(p_subscription_id),'') IS NULL OR p_occurred_at IS NULL
     OR p_plan IS NULL OR p_plan NOT IN ('free','freelance') OR p_status IS NULL OR p_status NOT IN ('active','trialing','past_due','canceled','expired') THEN
    RAISE EXCEPTION 'Invalid ordered event';
  END IF;
  IF p_status IN ('active','trialing') AND (p_plan <> 'freelance' OR p_period_start IS NULL OR p_period_end IS NULL OR p_period_end <= p_period_start) THEN
    RAISE EXCEPTION 'Invalid active entitlement';
  END IF;
  IF p_status IN ('canceled','expired') AND p_plan <> 'free' THEN RAISE EXCEPTION 'Invalid terminal entitlement'; END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user_id::text,1));
  INSERT INTO public.subscription_events(provider,event_id,event_type,user_id,occurred_at,subscription_id,outcome)
  VALUES (p_provider,p_event_id,p_event_type,p_user_id,p_occurred_at,p_subscription_id,'received') ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS inserted = ROW_COUNT;
  IF inserted = 0 THEN
    SELECT * INTO receipt FROM public.subscription_events WHERE provider=p_provider AND event_id=p_event_id;
    IF receipt.user_id IS DISTINCT FROM p_user_id OR receipt.event_type IS DISTINCT FROM p_event_type
       OR receipt.occurred_at IS DISTINCT FROM p_occurred_at OR receipt.subscription_id IS DISTINCT FROM p_subscription_id THEN
      RAISE EXCEPTION 'Conflicting or historical event ID; reconcile';
    END IF;
    RETURN false;
  END IF;
  SELECT * INTO profile FROM public.profiles WHERE id=p_user_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Profile not found'; END IF;
  SELECT * INTO cur FROM public.subscription_event_cursor WHERE user_id=p_user_id;
  IF cur.user_id IS NOT NULL AND cur.provider <> p_provider THEN RAISE EXCEPTION 'Provider reconciliation required'; END IF;
  -- Preserve tombstones even for noncanonical subscriptions, without advancing the profile watermark.
  SELECT * INTO subcur FROM public.subscription_per_id_cursor WHERE user_id=p_user_id AND provider=p_provider AND subscription_id=p_subscription_id;
  IF FOUND THEN
    IF p_occurred_at < subcur.occurred_at THEN
      UPDATE public.subscription_events SET outcome='stale' WHERE provider=p_provider AND event_id=p_event_id;
      RETURN false;
    END IF;
    IF p_occurred_at = subcur.occurred_at THEN RAISE EXCEPTION 'Ambiguous event ordering; reconcile authoritative state'; END IF;
  END IF;
  INSERT INTO public.subscription_per_id_cursor(user_id,provider,subscription_id,occurred_at,event_id)
  VALUES (p_user_id,p_provider,p_subscription_id,p_occurred_at,p_event_id)
  ON CONFLICT(user_id,provider,subscription_id) DO UPDATE SET occurred_at=excluded.occurred_at,event_id=excluded.event_id;
  IF cur.user_id IS NOT NULL THEN
    -- A noncanonical subscription cannot overwrite a live canonical subscription or advance its cursor.
    IF cur.subscription_id <> p_subscription_id AND profile.subscription_status IN ('active','trialing','past_due') THEN
      UPDATE public.subscription_events SET outcome='noncanonical' WHERE provider=p_provider AND event_id=p_event_id;
      RETURN false;
    END IF;
    IF p_occurred_at < cur.occurred_at THEN
      UPDATE public.subscription_events SET outcome='stale' WHERE provider=p_provider AND event_id=p_event_id;
      RETURN false;
    END IF;
    IF p_occurred_at = cur.occurred_at THEN RAISE EXCEPTION 'Ambiguous event ordering; reconcile authoritative state'; END IF;
    IF cur.subscription_id <> p_subscription_id AND p_status NOT IN ('active','trialing') THEN
      UPDATE public.subscription_events SET outcome='noncanonical' WHERE provider=p_provider AND event_id=p_event_id;
      RETURN false;
    END IF;
  ELSIF coalesce(profile.plan,'free') <> 'free' OR profile.stripe_subscription_id IS NOT NULL OR profile.stripe_customer_id IS NOT NULL THEN
    RAISE EXCEPTION 'Existing billing mapping requires reconciliation';
  END IF;
  UPDATE public.profiles SET plan=p_plan,subscription_status=p_status,current_period_start=p_period_start,
    current_period_end=p_period_end,cancel_at_period_end=coalesce(p_cancel_at_period_end,false),updated_at=now() WHERE id=p_user_id;
  INSERT INTO public.subscription_event_cursor(user_id,provider,subscription_id,occurred_at,event_id)
  VALUES (p_user_id,p_provider,p_subscription_id,p_occurred_at,p_event_id)
  ON CONFLICT(user_id) DO UPDATE SET provider=excluded.provider,subscription_id=excluded.subscription_id,occurred_at=excluded.occurred_at,event_id=excluded.event_id;
  UPDATE public.subscription_events SET outcome='applied' WHERE provider=p_provider AND event_id=p_event_id;
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.apply_ordered_subscription_event(text,text,text,uuid,text,text,timestamptz,timestamptz,boolean,timestamptz,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_ordered_subscription_event(text,text,text,uuid,text,text,timestamptz,timestamptz,boolean,timestamptz,text) TO service_role;
