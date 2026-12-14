-- Individual quota and verified bonus balance only. Do not infer a shared Team
-- account from a subscription on a profile. No provider is activated by this migration.
CREATE FUNCTION public.admit_zang_individual_ai_usage(
  p_user_id uuid, p_meeting_id uuid, p_audio_path text, p_period_start date,
  p_monthly_limit integer, p_duration_seconds integer, p_base_seconds_limit integer
) RETURNS TABLE (allowed boolean, reason text, used_count integer, used_seconds integer, seconds_limit integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  account record;
  admission record;
  prior_seconds bigint;
  effective_limit bigint;
  bonus_cost integer := 0;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Only trusted server operations may admit audio processing';
  END IF;
  IF p_user_id IS NULL OR p_period_start IS NULL
     OR p_monthly_limit IS NULL OR p_monthly_limit < 1
     OR p_duration_seconds IS NULL OR p_duration_seconds < 1
     OR (p_base_seconds_limit IS NOT NULL AND p_base_seconds_limit <> 36000) THEN
    RAISE EXCEPTION 'Invalid individual admission limits';
  END IF;

  -- Same lock as apply_time_topup, then the reservation's user-period lock.
  -- The period lock is reentrant inside admit_meeting_ai_processing.
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user_id::text, 2));
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user_id::text || p_period_start::text, 0));
  SELECT plan, subscription_status, current_period_start, current_period_end, bonus_seconds_balance
    INTO account FROM public.profiles WHERE id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN QUERY SELECT false, 'billing_period_unavailable'::text, 0, 0, p_base_seconds_limit;
    RETURN;
  END IF;

  IF p_base_seconds_limit IS NOT NULL THEN
    IF account.plan IS DISTINCT FROM 'freelance'
       OR account.subscription_status IS NULL
       OR account.subscription_status NOT IN ('active', 'trialing')
       OR account.current_period_start IS NULL OR account.current_period_start > now()
       OR account.current_period_end IS NULL OR account.current_period_end <= now()
       OR p_period_start < (account.current_period_start AT TIME ZONE 'UTC')::date
       OR p_period_start > (now() AT TIME ZONE 'UTC')::date THEN
      RETURN QUERY SELECT false, 'billing_period_unavailable'::text, 0, 0, p_base_seconds_limit;
      RETURN;
    END IF;
    SELECT coalesce(sum(u.duration_seconds), 0) INTO prior_seconds
      FROM public.ai_usage_events AS u
      WHERE u.user_id = p_user_id AND u.period_start = p_period_start;
    effective_limit := greatest(p_base_seconds_limit, prior_seconds) + account.bonus_seconds_balance;
    bonus_cost := greatest(0, prior_seconds + p_duration_seconds - greatest(p_base_seconds_limit, prior_seconds))::integer;
  ELSIF p_monthly_limit <> 5 OR (account.plan IN ('team', 'freelance') AND account.subscription_status IN ('active', 'trialing')) THEN
    RETURN QUERY SELECT false, 'billing_period_unavailable'::text, 0, 0, NULL::integer;
    RETURN;
  END IF;

  SELECT * INTO STRICT admission FROM public.admit_meeting_ai_processing(
    p_user_id, p_meeting_id, p_audio_path, p_period_start,
    p_monthly_limit, p_duration_seconds, CASE WHEN effective_limit IS NOT NULL THEN least(effective_limit, 2147483647)::integer ELSE NULL::integer END
  );
  IF admission.allowed AND bonus_cost > 0 THEN
    UPDATE public.profiles SET bonus_seconds_balance = bonus_seconds_balance - bonus_cost, updated_at = now()
      WHERE id = p_user_id AND bonus_seconds_balance >= bonus_cost;
    IF NOT FOUND THEN
      -- The transaction rolls back both the usage event and the processing claim.
      RAISE EXCEPTION 'Atomic individual bonus admission guard failed';
    END IF;
  END IF;
  RETURN QUERY SELECT admission.allowed, admission.reason, admission.used_count, admission.used_seconds,
    CASE WHEN effective_limit IS NOT NULL THEN least(effective_limit, 2147483647)::integer ELSE NULL::integer END;
END;
$$;
REVOKE ALL ON FUNCTION public.admit_zang_individual_ai_usage(uuid, uuid, text, date, integer, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admit_zang_individual_ai_usage(uuid, uuid, text, date, integer, integer, integer) TO service_role;
-- Keeping the legacy function definition avoids rewriting migration history; it
-- cannot debit independently through the service API after this migration.
REVOKE EXECUTE ON FUNCTION public.consume_bonus_seconds(uuid, integer) FROM service_role;
