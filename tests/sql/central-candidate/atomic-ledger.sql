-- Review-only candidate: requires PR #17 topup_events, bonus_seconds_balance and existing
-- reserve_meeting_ai_usage/apply_time_topup RPCs. NOT a production migration.
-- The GERCON signature/transaction identity contract is still pending. Only a verified
-- server-side adapter may call these RPCs; no HTTP/webhook exposure is added here.
CREATE TABLE public.zang_candidate_central_topups (
  transaction_id text PRIMARY KEY CHECK (length(transaction_id) BETWEEN 1 AND 200),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  received_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.zang_candidate_central_topups ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.zang_candidate_central_topups FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON public.zang_candidate_central_topups TO service_role;
CREATE TABLE public.zang_candidate_central_topup_receipts (
  event_id text PRIMARY KEY CHECK (length(event_id) BETWEEN 1 AND 200),
  transaction_id text NOT NULL REFERENCES public.zang_candidate_central_topups(transaction_id) ON DELETE CASCADE,
  received_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.zang_candidate_central_topup_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.zang_candidate_central_topup_receipts FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON public.zang_candidate_central_topup_receipts TO service_role;

CREATE FUNCTION public.zang_candidate_apply_central_topup(
  p_transaction_id text, p_event_id text, p_user_id uuid
) RETURNS boolean
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE previous_owner uuid; previous_tx text; inserted integer; receipt_inserted integer;
BEGIN
  IF current_user <> 'service_role' OR auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'trusted server required' USING ERRCODE='42501';
  END IF;
  IF p_user_id IS NULL OR p_transaction_id IS NULL OR p_event_id IS NULL
     OR length(p_transaction_id) NOT BETWEEN 1 AND 200 OR length(p_event_id) NOT BETWEEN 1 AND 200
     OR btrim(p_transaction_id) <> p_transaction_id OR btrim(p_event_id) <> p_event_id THEN
    RAISE EXCEPTION 'invalid normalized identifiers';
  END IF;
  -- Same lock as apply_time_topup/consume_bonus_seconds. The ledger and the old
  -- topup_events credit commit together, or both roll back on any exception.
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user_id::text,2));
  INSERT INTO public.zang_candidate_central_topups(transaction_id,user_id)
  VALUES(p_transaction_id,p_user_id) ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS inserted = ROW_COUNT;
  SELECT t.user_id INTO previous_owner FROM public.zang_candidate_central_topups t WHERE t.transaction_id=p_transaction_id;
  IF previous_owner IS DISTINCT FROM p_user_id THEN
    RAISE EXCEPTION 'transaction/event identity conflict';
  END IF;
  -- Record *every* distinct delivery ID, not just the first ID of a transaction.
  INSERT INTO public.zang_candidate_central_topup_receipts(event_id,transaction_id)
  VALUES(p_event_id,p_transaction_id) ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS receipt_inserted = ROW_COUNT;
  IF receipt_inserted = 0 THEN
    SELECT t.transaction_id INTO previous_tx FROM public.zang_candidate_central_topup_receipts t WHERE t.event_id=p_event_id;
    IF previous_tx IS DISTINCT FROM p_transaction_id THEN
      RAISE EXCEPTION 'transaction/event identity conflict';
    END IF;
  END IF;
  IF inserted = 0 THEN RETURN false; END IF;
  IF public.apply_time_topup('hs-simple-central-v12',p_transaction_id,p_user_id,18000) IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'historical topup requires reconciliation';
  END IF;
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.zang_candidate_apply_central_topup(text,text,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.zang_candidate_apply_central_topup(text,text,uuid) TO service_role;

CREATE FUNCTION public.zang_candidate_reserve_with_bonus(
  p_user_id uuid,p_meeting_id uuid,p_duration_seconds integer
) RETURNS TABLE(allowed boolean,used_count integer,limit_count integer,used_seconds integer,seconds_limit integer,reason text,bonus_consumed integer,bonus_remaining integer)
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE prof record; window_start date; base_limit integer; count_limit integer; prior_seconds bigint;
        effective_limit bigint; spend integer:=0; remaining integer; res record;
BEGIN
  IF current_user <> 'service_role' OR auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'trusted server required' USING ERRCODE='42501';
  END IF;
  IF p_duration_seconds IS NULL OR p_duration_seconds <= 0 OR p_user_id IS NULL OR p_meeting_id IS NULL THEN
    RAISE EXCEPTION 'invalid reservation input';
  END IF;
  -- Serialize grants/spends across periods and coordinate with the legacy reservation lock.
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user_id::text,2));
  SELECT p.plan,p.subscription_status,p.current_period_start,p.current_period_end,p.bonus_seconds_balance
  INTO prof FROM public.profiles p WHERE p.id=p_user_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'profile not found'; END IF;
  remaining:=prof.bonus_seconds_balance;
  IF prof.plan IN ('freelance','team') AND prof.subscription_status IN ('active','trialing') THEN
    IF prof.current_period_start IS NULL OR prof.current_period_end IS NULL
       OR prof.current_period_start > now() OR prof.current_period_end <= now()
       OR prof.current_period_end <= prof.current_period_start THEN RAISE EXCEPTION 'billing period unavailable'; END IF;
    -- Annual quota allocation is not yet agreed. Fail closed instead of treating a
    -- twelve-month subscription as one monthly allowance.
    IF prof.current_period_end-prof.current_period_start > interval '35 days' THEN
      RAISE EXCEPTION 'annual allowance policy pending';
    END IF;
    window_start:=(prof.current_period_start AT TIME ZONE 'UTC')::date;
    base_limit:=CASE WHEN prof.plan='freelance' THEN 36000 ELSE 126000 END;
    count_limit:=2147483647;
  ELSE
    window_start:=date_trunc('month',now() AT TIME ZONE 'UTC')::date;
    count_limit:=5; base_limit:=NULL;
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user_id::text||window_start::text,0));
  SELECT coalesce(sum(u.duration_seconds),0) INTO prior_seconds FROM public.ai_usage_events u
     WHERE u.user_id=p_user_id AND u.period_start=window_start;
  IF base_limit IS NOT NULL THEN
    -- Already-spent bonus seconds are in prior_seconds AND have already been debited
    -- from the remaining balance. Count them once, rather than subtracting twice.
    effective_limit:=greatest(base_limit::bigint,prior_seconds)+remaining;
    IF effective_limit>2147483647 THEN RAISE EXCEPTION 'quota exceeds supported range'; END IF;
    spend:=greatest(0::bigint,p_duration_seconds::bigint-greatest(0::bigint,base_limit::bigint-prior_seconds))::integer;
  ELSE effective_limit:=NULL;
  END IF;
  SELECT * INTO STRICT res FROM public.reserve_meeting_ai_usage(p_user_id,p_meeting_id,window_start,count_limit,p_duration_seconds,effective_limit::integer);
  IF res.allowed AND spend>0 THEN
    UPDATE public.profiles p SET bonus_seconds_balance=p.bonus_seconds_balance-spend,updated_at=now()
    WHERE p.id=p_user_id AND p.bonus_seconds_balance>=spend RETURNING p.bonus_seconds_balance INTO remaining;
    IF NOT FOUND THEN RAISE EXCEPTION 'insufficient locked balance'; END IF;
  ELSE spend:=0;
  END IF;
  RETURN QUERY SELECT res.allowed,res.used_count,res.limit_count,res.used_seconds,res.seconds_limit,res.reason,spend,remaining;
END;
$$;
REVOKE ALL ON FUNCTION public.zang_candidate_reserve_with_bonus(uuid,uuid,integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.zang_candidate_reserve_with_bonus(uuid,uuid,integer) TO service_role;
