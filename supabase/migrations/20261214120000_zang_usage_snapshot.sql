-- Read-only allowance snapshot for the signed-in owner. The usage ledger remains private.
CREATE FUNCTION public.get_zang_usage_snapshot(p_period_start date)
RETURNS TABLE (used_count bigint, used_seconds bigint, bonus_seconds integer)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  owner_id uuid := auth.uid();
  legacy_count bigint := 0;
BEGIN
  IF owner_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF pg_catalog.to_regclass('public.usage') IS NOT NULL THEN
    EXECUTE 'SELECT count(*) FROM public.usage AS old
      WHERE old.user_id=$1 AND old.period_start=$2
      AND NOT EXISTS (SELECT 1 FROM public.ai_usage_events AS fresh
        WHERE fresh.user_id=old.user_id AND fresh.meeting_id=old.meeting_id AND fresh.period_start=old.period_start)'
    INTO legacy_count USING owner_id, p_period_start;
  END IF;

  RETURN QUERY SELECT count(events.duration_seconds) + legacy_count, coalesce(sum(events.duration_seconds), 0), profile.bonus_seconds_balance
  FROM public.profiles AS profile
  LEFT JOIN LATERAL (
    SELECT usage.duration_seconds
    FROM public.ai_usage_events AS usage
    WHERE usage.user_id = owner_id AND usage.period_start = p_period_start
  ) AS events ON true
  WHERE profile.id = owner_id
  GROUP BY profile.bonus_seconds_balance;
END;
$$;
REVOKE ALL ON FUNCTION public.get_zang_usage_snapshot(date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_zang_usage_snapshot(date) TO authenticated;
