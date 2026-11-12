ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS monthly_audio_limit_seconds integer NOT NULL DEFAULT 0 CHECK (monthly_audio_limit_seconds IN (0,36000));
CREATE OR REPLACE FUNCTION public.protect_lemon_fields() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
 IF current_user NOT IN ('service_role','postgres','supabase_admin') THEN
  IF TG_OP = 'INSERT' THEN
   NEW.plan := 'free';
   NEW.monthly_audio_limit_seconds := 0;
   NEW.subscription_status := NULL;
   NEW.current_period_start := NULL;
   NEW.current_period_end := NULL;
   NEW.cancel_at_period_end := false;
   NEW.lemon_customer_id := NULL;
   NEW.lemon_subscription_id := NULL;
   NEW.lemon_updated_at := NULL;
  ELSIF NEW.monthly_audio_limit_seconds IS DISTINCT FROM OLD.monthly_audio_limit_seconds
    OR NEW.plan IS DISTINCT FROM OLD.plan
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

CREATE OR REPLACE FUNCTION public.apply_lemon_subscription(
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
  monthly_audio_limit_seconds = CASE WHEN p_state->>'plan'='freelance' AND p_state->>'subscription_status'='active' THEN 36000 ELSE 0 END,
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

